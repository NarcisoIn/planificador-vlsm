-- | Núcleo VLSM: dimensionamiento, orden de asignación, cursor y resumen.
--
-- Todo es puro: 'planRequest' es una función matemática de la solicitud al
-- plan. La misma entrada produce siempre la misma salida (determinismo), sin
-- estado global, sin aleatoriedad y sin E/S.
module VLSM
  ( plannedHosts
  , Sized (..)
  , sizeRequirement
  , allocationOrder
  , allocate
  , planRequest
  , percentHundredths
  , summarize
  ) where

import Control.Monad (foldM)
import Data.List (sortBy)
import Data.Ord (Down (..), comparing)
import Network
import Types

-- | Hosts con holgura: ⌈hosts × (100 + holgura) / 100⌉ con aritmética entera.
-- El techo de a / b con enteros positivos es (a + b − 1) div b.
plannedHosts :: Integer -> Integer -> Integer
plannedHosts hosts growth = (hosts * (100 + growth) + 99) `div` 100

-- | Un requerimiento con su tamaño ya calculado.
data Sized = Sized
  { sizedReq :: Requirement
  , sizedPlanned :: Integer
  , sizedHostBits :: Int -- ^ bits de host del bloque (prefijo = 32 − bits)
  }
  deriving (Eq, Show)

-- | Dimensiona un requerimiento: hosts con holgura y bloque mínimo.
sizeRequirement :: Requirement -> Sized
sizeRequirement r = Sized r planned (hostBitsFor planned)
  where
    planned = plannedHosts (reqHosts r) (reqGrowth r)

-- | Rechaza con HOSTS_TOO_LARGE un requerimiento cuyo bloque, por sí solo, es
-- más grande que toda la red base.
--
-- Devuelve 'Either': 'Left' lleva el error y 'Right' el valor sin cambios.
-- Así el error es un valor más que se puede combinar, no una excepción.
checkFitsBase :: Block -> Sized -> Either EngineError Sized
checkFitsBase base s
  | sizedHostBits s <= 32 - blockPrefix base = Right s
  | otherwise = Left (mkError HostsTooLarge (Just field) message)
  where
    r = sizedReq s
    field = requirementField (reqIndex r) (Just "hosts")
    baseText = renderBlock base
    message
      | sizedHostBits s <= 32 =
          quoted (reqName r) ++ " necesita un /" ++ show (32 - sizedHostBits s)
            ++ " (" ++ show (sizeForHostBits (sizedHostBits s)) ++ " direcciones)"
            ++ " y la red base " ++ baseText ++ " solo tiene " ++ show (blockSize base)
      | otherwise =
          -- Ni todo IPv4 alcanza: no existe un prefijo que nombrar.
          quoted (reqName r) ++ " necesita más direcciones de las que tiene todo IPv4 ("
            ++ show (sizeForHostBits 32) ++ ") y la red base " ++ baseText
            ++ " solo tiene " ++ show (blockSize base)

sizeForHostBits :: Int -> Integer
sizeForHostBits h = 2 ^ h

quoted :: String -> String
quoted s = "\"" ++ s ++ "\""

-- | Orden de asignación: bloque mayor primero.
--
-- 'sortBy' de Data.List es estable (merge sort): ante empates conserva el
-- orden de entrada. 'comparing' y 'Down' son funciones de orden superior que
-- construyen el comparador: "comparar por bits de host, de mayor a menor".
allocationOrder :: [Sized] -> [Sized]
allocationOrder = sortBy (comparing (Down . sizedHostBits))

-- | Asigna los bloques con un cursor que avanza desde el inicio de la base.
--
-- 'foldM' en la mónada 'Either' es un pliegue que puede fallar: el
-- acumulador es (cursor, subredes asignadas). Cada paso devuelve 'Right' con
-- el nuevo acumulador o 'Left' con DOES_NOT_FIT, y en el primer 'Left' el
-- pliegue se corta sin procesar el resto: así se modela "detenerse en cuanto
-- algo no cabe" sin banderas ni excepciones.
allocate :: Block -> [Sized] -> Either EngineError [Subnet]
allocate base sized = reverse . snd <$> foldM step (blockStart base, []) sized
  where
    step (cursor, acc) s
      | cursor + size <= blockEnd base = Right (cursor + size, subnet : acc)
      | otherwise = Left (doesNotFit s (blockEnd base - cursor))
      where
        prefix = 32 - sizedHostBits s
        size = sizeForPrefix prefix
        r = sizedReq s
        subnet =
          Subnet
            { subnetIndex = reqIndex r
            , subnetName = reqName r
            , subnetRequested = reqHosts r
            , subnetPlanned = sizedPlanned s
            , subnetBlock = Block cursor prefix
            }

-- | Error DOES_NOT_FIT con el mensaje exacto del contrato.
doesNotFit :: Sized -> Integer -> EngineError
doesNotFit s remaining = mkError DoesNotFit (Just (requirementField (reqIndex r) Nothing)) message
  where
    r = sizedReq s
    h = sizedHostBits s
    tailText
      | remaining <= 0 = "ya no quedan direcciones libres"
      | otherwise = "solo quedan " ++ show remaining ++ " libres"
    message =
      "No cabe " ++ quoted (reqName r) ++ ": necesita un /" ++ show (32 - h)
        ++ " (" ++ show (sizeForHostBits h) ++ " direcciones) y " ++ tailText

-- | Porcentaje en centésimas, redondeado con mitades hacia arriba y solo con
-- enteros: round_half_up(a × 10000 / b) = (a × 20000 + b) div (2b).
percentHundredths :: Integer -> Integer -> Integer
percentHundredths _ 0 = 0
percentHundredths a b = (a * 20000 + b) `div` (2 * b)

-- | Resumen del plan. 'sum' y 'map' son funciones de orden superior
-- compuestas sobre la lista de subredes.
summarize :: Block -> [Subnet] -> Summary
summarize base subnets =
  Summary
    { summaryTotal = total
    , summaryAllocated = allocated
    , summaryFree = total - allocated
    , summaryUsageHundredths = percentHundredths allocated total
    , summaryEfficiencyHundredths = percentHundredths planned allocated
    }
  where
    total = blockSize base
    allocated = sum (map (blockSize . subnetBlock) subnets)
    planned = sum (map subnetPlanned subnets)

-- | El plan completo como composición de pasos que pueden fallar.
--
-- La notación do en 'Either' encadena: dimensionar y comprobar contra la base
-- ('traverse' corta en el primer HOSTS_TOO_LARGE, en orden de entrada),
-- ordenar, asignar con el cursor y calcular libres y resumen.
planRequest :: Request -> Either EngineError Plan
planRequest req = do
  let base = requestBase req
  sized <- traverse (checkFitsBase base . sizeRequirement) (requestRequirements req)
  subnets <- allocate base (allocationOrder sized)
  pure
    Plan
      { planBase = base
      , planSubnets = subnets
      , planFree = complementBlocks base (map subnetBlock subnets)
      , planSummary = summarize base subnets
      }
