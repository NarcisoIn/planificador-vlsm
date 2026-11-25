-- | Validación de entrada y postcondiciones del plan.
--
-- Esta es la parte "lógica" del motor. La validación de entrada convierte una
-- 'RawRequest' en una 'Request' (o un error); las postcondiciones son
-- predicados puros sobre el plan, escritos como fórmulas de la lógica de
-- primer orden, que se verifican antes de responder y que las pruebas
-- reutilizan como propiedades de QuickCheck.
module Validate
  ( -- * Validación de entrada
    validateRequest
  , normalizeName
  , maxRequirements
  , maxNameLength
  , maxGrowth
    -- * Postcondiciones
  , Postcondition (..)
  , postconditions
  , checkPostconditions
  , noOverlaps
  , withinBase
  , allAligned
  , exactCoverage
  , freeBlocksMaximal
  , blocksSufficient
  , blocksMinimal
  , descendingOrder
  , everyRequirementOnce
  ) where

import Control.Monad (foldM, unless, when)
import Data.Char (toLower)
import Data.List (intercalate, sortOn)
import qualified Data.Map.Strict as Map
import IPv4
import Network
import Types
import VLSM (plannedHosts)

-- ---------------------------------------------------------------------------
-- Límites del contrato
-- ---------------------------------------------------------------------------

maxRequirements, maxNameLength :: Int
maxRequirements = 256
maxNameLength = 64

maxGrowth :: Integer
maxGrowth = 300

-- ---------------------------------------------------------------------------
-- Validación de entrada
-- ---------------------------------------------------------------------------

-- | Valida la solicitud en tres etapas encadenadas en la mónada 'Either':
-- rangos (INVALID_INPUT), red base (INVALID_BASE) y nombres únicos
-- (DUPLICATE_NAME). El primer 'Left' detiene la cadena.
validateRequest :: RawRequest -> Either EngineError Request
validateRequest raw = do
  checkRanges raw
  base <- validateBase (rawBase raw)
  checkDuplicateNames (rawRequirements raw)
  let global = maybe 0 id (rawGlobalGrowth raw)
      -- Holgura efectiva: la del requerimiento si existe; si no, la global
      -- (que a su vez vale 0 si no vino). 'maybe' es pattern matching sobre
      -- 'Maybe' empaquetado como función de orden superior.
      toRequirement i r =
        Requirement
          { reqIndex = i
          , reqName = rawName r
          , reqHosts = rawHosts r
          , reqGrowth = maybe global id (rawGrowth r)
          }
  pure
    Request
      { requestBase = base
      , requestRequirements = zipWith toRequirement [0 ..] (rawRequirements raw)
      }

invalidInput :: String -> String -> EngineError
invalidInput field = mkError InvalidInput (Just field)

-- | Rangos del esquema que el tipo no expresa por sí solo.
--
-- 'mapM_' recorre los requerimientos con su índice (zip [0..]) y se detiene
-- en el primer error: es un recorrido monádico en 'Either'.
checkRanges :: RawRequest -> Either EngineError ()
checkRanges raw = do
  checkGrowth "growthPercent" (rawGlobalGrowth raw)
  let reqs = rawRequirements raw
  when (null reqs) $
    Left (invalidInput "requirements" "Debe haber al menos un requerimiento en requirements")
  when (length reqs > maxRequirements) $
    Left
      ( invalidInput "requirements" $
          "Se permiten como máximo " ++ show maxRequirements ++ " requerimientos en requirements"
      )
  mapM_ (uncurry checkRequirement) (zip [0 ..] reqs)
  where
    checkRequirement :: Int -> RawRequirement -> Either EngineError ()
    checkRequirement i r = do
      let nameLen = length (rawName r)
      -- Un nombre que queda vacío al recortar espacios cuenta como vacío.
      when (null (normalizeName (rawName r))) $
        Left (invalidInput (requirementField i (Just "name")) "El nombre no puede estar vacío")
      when (nameLen > maxNameLength) $
        Left
          ( invalidInput (requirementField i (Just "name")) $
              "El nombre tiene " ++ show nameLen ++ " caracteres; el máximo es "
                ++ show maxNameLength
          )
      when (rawHosts r < 1) $
        Left
          ( invalidInput (requirementField i (Just "hosts")) $
              "hosts debe ser al menos 1 en " ++ requirementField i Nothing
          )
      checkGrowth (requirementField i (Just "growthPercent")) (rawGrowth r)

    checkGrowth :: String -> Maybe Integer -> Either EngineError ()
    checkGrowth _ Nothing = Right ()
    checkGrowth field (Just g) =
      unless (g >= 0 && g <= maxGrowth) $
        Left
          ( invalidInput field $
              "La holgura (" ++ field ++ ") debe estar entre 0 y " ++ show maxGrowth
                ++ " %"
          )

-- | Red base: CIDR estricto, prefijo ≤ /30 y alineada.
validateBase :: String -> Either EngineError Block
validateBase text = case parseCidr text of
  Nothing ->
    Left
      ( baseError $
          "La red base (baseNetwork) no es un CIDR IPv4 válido: se espera a.b.c.d/p con "
            ++ "octetos de 0 a 255 sin ceros a la izquierda y prefijo de 0 a 32"
      )
  Just (ip, p)
    | p > 30 -> Left (baseError "La red base debe tener prefijo /30 o menor")
    | not (isAligned block) ->
        Left
          ( baseError $
              "La red base no está alineada: ¿quisiste decir "
                ++ renderBlock (alignDown block) ++ "?"
          )
    | otherwise -> Right block
    where
      block = Block (ipv4ToInteger ip) p
  where
    baseError = mkError InvalidBase (Just "baseNetwork")

-- | Normalización de nombres: recortar, colapsar espacios internos y pasar a
-- minúsculas. Es una composición de tres funciones: 'words' separa por
-- espacios (lo que recorta y colapsa), 'unwords' vuelve a unir con un solo
-- espacio y 'map toLower' pasa a minúsculas.
normalizeName :: String -> String
normalizeName = map toLower . unwords . words

-- | Nombres únicos tras normalizar. 'foldM' recorre los nombres acumulando un
-- diccionario (Data.Map) de nombres ya vistos; al encontrar el segundo
-- repetido, corta con DUPLICATE_NAME apuntando a ese segundo nombre.
checkDuplicateNames :: [RawRequirement] -> Either EngineError ()
checkDuplicateNames reqs = () <$ foldM step Map.empty (zip [0 :: Int ..] reqs)
  where
    step seen (i, r)
      | Map.member key seen =
          Left
            ( mkError
                DuplicateName
                (Just (requirementField i (Just "name")))
                ("El nombre \"" ++ rawName r ++ "\" está repetido")
            )
      | otherwise = Right (Map.insert key i seen)
      where
        key = normalizeName (rawName r)

-- ---------------------------------------------------------------------------
-- Postcondiciones
-- ---------------------------------------------------------------------------
--
-- Notación: B es la red base, S la lista de subredes en orden de asignación,
-- F la lista de bloques libres y R los requerimientos validados.
-- [inicio(x), fin(x)) es el intervalo de direcciones del bloque x y
-- |x| = fin(x) − inicio(x) su tamaño.
--
-- Invariante global que el motor garantiza antes de responder:
--
--   ∀ plan p.  sinTraslapes(p) ∧ dentroDeBase(p) ∧ alineados(p)
--            ∧ coberturaExacta(p) ∧ libresMaximos(p) ∧ suficientes(p)
--            ∧ minimos(p) ∧ ordenDescendente(p) ∧ completo(p)

-- | Una postcondición con nombre: un predicado puro sobre solicitud y plan.
-- Guardar funciones dentro de un registro es posible porque en Haskell las
-- funciones son valores de primera clase.
data Postcondition = Postcondition
  { postconditionName :: String
  , postconditionHolds :: Request -> Plan -> Bool
  }

-- | Todas las postcondiciones, en el orden en que se verifican.
postconditions :: [Postcondition]
postconditions =
  [ Postcondition "sinTraslapes" noOverlaps
  , Postcondition "dentroDeBase" withinBase
  , Postcondition "alineados" allAligned
  , Postcondition "coberturaExacta" exactCoverage
  , Postcondition "libresMaximos" freeBlocksMaximal
  , Postcondition "suficientes" blocksSufficient
  , Postcondition "minimos" blocksMinimal
  , Postcondition "ordenDescendente" descendingOrder
  , Postcondition "completo" everyRequirementOnce
  ]

-- | Verifica todas las postcondiciones. Si alguna falla, el plan no se
-- entrega y la respuesta es INTERNAL_ERROR con el nombre de las que fallaron.
--
-- 'filter' recibe un predicado construido al vuelo (aplicación parcial de
-- 'postconditionHolds'): función de orden superior sobre una lista de
-- funciones.
checkPostconditions :: Request -> Plan -> Either EngineError Plan
checkPostconditions req plan =
  case filter (\pc -> not (postconditionHolds pc req plan)) postconditions of
    [] -> Right plan
    failed ->
      Left
        ( mkError InternalError Nothing $
            "Error interno: el plan no cumple las postcondiciones ("
              ++ intercalate ", " (map postconditionName failed)
              ++ ")"
        )

subnetBlocks :: Plan -> [Block]
subnetBlocks = map subnetBlock . planSubnets

-- | Todos los pares distintos (i < j) de una lista.
distinctPairs :: [a] -> [(a, a)]
distinctPairs xs = [(a, b) | (i, a) <- ixs, (j, b) <- ixs, i < j]
  where
    ixs = zip [0 :: Int ..] xs

-- | sinTraslapes(p):  ∀ s, t ∈ S. s ≠ t ⇒ fin(s) ≤ inicio(t) ∨ fin(t) ≤ inicio(s)
noOverlaps :: Request -> Plan -> Bool
noOverlaps _ plan = not (any (uncurry overlaps) (distinctPairs (subnetBlocks plan)))

-- | dentroDeBase(p):  ∀ x ∈ S ∪ F. inicio(B) ≤ inicio(x) ∧ fin(x) ≤ fin(B)
withinBase :: Request -> Plan -> Bool
withinBase _ plan = all (contains (planBase plan)) (subnetBlocks plan ++ planFree plan)

-- | alineados(p):  ∀ x ∈ S ∪ F. inicio(x) mod |x| = 0
allAligned :: Request -> Plan -> Bool
allAligned _ plan = all isAligned (subnetBlocks plan ++ planFree plan)

-- | coberturaExacta(p): los bloques de S ∪ F, ordenados por inicio
-- x₁, …, xₙ, forman un mosaico de la base sin huecos ni traslapes:
--
--   inicio(x₁) = inicio(B) ∧ fin(xₙ) = fin(B) ∧ ∀ k < n. fin(xₖ) = inicio(xₖ₊₁)
coverage :: Plan -> Bool
coverage plan = case sortOn blockStart (subnetBlocks plan ++ planFree plan) of
  [] -> False
  sorted@(firstBlock : _) ->
    blockStart firstBlock == blockStart base
      && and (zipWith (\a b -> blockEnd a == blockStart b) sorted (drop 1 sorted))
      && lastEnd sorted == blockEnd base
  where
    base = planBase plan
    lastEnd = foldl (\_ b -> blockEnd b) (-1)

exactCoverage :: Request -> Plan -> Bool
exactCoverage _ = coverage

-- | libresMaximos(p): F está en orden ascendente y ningún libre se puede
-- fusionar en un bloque alineado mayor que siga dentro de la base y libre:
--
--   ∀ k. inicio(fₖ) < inicio(fₖ₊₁)
--   ∧ ∀ f ∈ F. prefijo(f) = prefijo(B) ∨ ∃ s ∈ S. traslapa(padre(f), s)
--
-- (padre(f) es el bloque alineado del doble de tamaño que contiene a f).
freeBlocksMaximal :: Request -> Plan -> Bool
freeBlocksMaximal _ plan =
  and (zipWith (\a b -> blockStart a < blockStart b) free (drop 1 free))
    && all maximal free
  where
    free = planFree plan
    maximal f
      | blockPrefix f <= blockPrefix (planBase plan) = True
      | otherwise = case parentBlock f of
          Nothing -> True
          Just parent -> any (overlaps parent) (subnetBlocks plan)

-- | suficientes(p):  ∀ s ∈ S. |s| − 2 ≥ planeados(s)
blocksSufficient :: Request -> Plan -> Bool
blocksSufficient _ plan = all ok (planSubnets plan)
  where
    ok s = usableAddresses (subnetBlock s) >= subnetPlanned s

-- | minimos(p): ningún bloque más chico alcanzaría.
--
--   ∀ s ∈ S. prefijo(s) = 30 ∨ |s| / 2 − 2 < planeados(s)
blocksMinimal :: Request -> Plan -> Bool
blocksMinimal _ plan = all ok (planSubnets plan)
  where
    ok s =
      let b = subnetBlock s
       in blockPrefix b == 30 || blockSize b `div` 2 - 2 < subnetPlanned s

-- | ordenDescendente(p): bloques de mayor a menor y empates en orden de
-- entrada (ordenamiento estable):
--
--   ∀ k. |sₖ| > |sₖ₊₁| ∨ (|sₖ| = |sₖ₊₁| ∧ índice(sₖ) < índice(sₖ₊₁))
descendingOrder :: Request -> Plan -> Bool
descendingOrder _ plan = and (zipWith ordered subnets (drop 1 subnets))
  where
    subnets = planSubnets plan
    ordered a b =
      let sa = blockSize (subnetBlock a)
          sb = blockSize (subnetBlock b)
       in sa > sb || (sa == sb && subnetIndex a < subnetIndex b)

-- | completo(p): cada requerimiento aparece exactamente una vez, con su nombre,
-- sus hosts y los hosts planeados que dicta la fórmula de holgura:
--
--   |S| = |R| ∧ ∀ r ∈ R. ∃! s ∈ S. índice(s) = índice(r)
--             ∧ nombre(s) = nombre(r) ∧ pedidos(s) = hosts(r)
--             ∧ planeados(s) = ⌈hosts(r) · (100 + holgura(r)) / 100⌉
everyRequirementOnce :: Request -> Plan -> Bool
everyRequirementOnce req plan =
  length subnets == length reqs && all matchesOnce reqs
  where
    subnets = planSubnets plan
    reqs = requestRequirements req
    matchesOnce r = case filter (\s -> subnetIndex s == reqIndex r) subnets of
      [s] ->
        subnetName s == reqName r
          && subnetRequested s == reqHosts r
          && subnetPlanned s == plannedHosts (reqHosts r) (reqGrowth r)
      _ -> False
