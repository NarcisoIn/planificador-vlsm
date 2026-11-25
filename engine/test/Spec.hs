{-# LANGUAGE OverloadedStrings #-}

-- | Pruebas del motor: propiedades QuickCheck (las postcondiciones de
-- "Validate" reutilizadas como propiedades), fixtures del contrato y pruebas
-- unitarias.
module Main (main) where

import Control.Exception (IOException, try)
import Data.Aeson (Value (..), decode, decodeStrict, encode, object, toJSON, (.=))
import qualified Data.Aeson.KeyMap as KeyMap
import qualified Data.ByteString as BS
import qualified Data.ByteString.Lazy as BL
import Data.Either (isLeft, isRight)
import Data.Maybe (isJust, isNothing)
import Generators
import IPv4
import Json
import Network
import System.Environment (lookupEnv)
import Test.Hspec
import Test.QuickCheck
import Types
import VLSM
import Validate

main :: IO ()
main = do
  fixturesDir <- findFixturesDir
  hspec $ do
    propertiesSpec
    fixturesSpec fixturesDir
    unitSpec

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------

-- | Validación y plan, sin pasar por JSON.
planFor :: RawRequest -> Either EngineError (Request, Plan)
planFor raw = do
  validated <- validateRequest raw
  plan <- planRequest validated
  pure (validated, plan)

-- | Ejecuta la tubería completa sobre un JSON escrito a mano.
run :: Value -> Outcome
run = processRequest . BL.toStrict . encode

-- | El objeto "error" de una respuesta.
errorOf :: Outcome -> Maybe (Value, Value, Maybe Value)
errorOf o = do
  Object top <- decode (outcomeBody o)
  Object err <- KeyMap.lookup "error" top
  code <- KeyMap.lookup "code" err
  message <- KeyMap.lookup "message" err
  pure (code, message, KeyMap.lookup "field" err)

-- | Afirma código de salida, código de error, mensaje (si se da) y campo.
shouldFailWith :: Outcome -> (Int, String, Maybe String, Maybe String) -> Expectation
shouldFailWith o (exitCode, code, message, field) = do
  outcomeExitCode o `shouldBe` exitCode
  case errorOf o of
    Nothing -> expectationFailure ("La respuesta no es un error: " ++ show (outcomeBody o))
    Just (c, m, f) -> do
      c `shouldBe` toJSON code
      maybe (pure ()) (\msg -> m `shouldBe` toJSON msg) message
      f `shouldBe` fmap toJSON field

simpleRequest :: String -> [Value] -> Value
simpleRequest base reqs = object ["baseNetwork" .= base, "requirements" .= reqs]

req :: String -> Integer -> Value
req name hosts = object ["name" .= name, "hosts" .= hosts]

-- | Prefijos asignados en un resultado exitoso, en orden de asignación.
prefixesOf :: RawRequest -> Either EngineError [Int]
prefixesOf raw = map (blockPrefix . subnetBlock) . planSubnets . snd <$> planFor raw

-- ---------------------------------------------------------------------------
-- Propiedades
-- ---------------------------------------------------------------------------

-- | Cada postcondición como propiedad: para toda solicitud válida generada,
-- o el plan cumple la postcondición, o el motor rechazó la solicitud con un
-- error de capacidad (DOES_NOT_FIT o HOSTS_TOO_LARGE). Nunca otra cosa.
postconditionProperty :: Postcondition -> Property
postconditionProperty pc =
  withMaxSuccess 1000 $
    forAll genRawRequest $ \raw ->
      let outcome = planFor raw
       in cover 30 (isRight outcome) "cabe" $
            cover 10 (isLeft outcome) "no cabe" $
              case outcome of
                Right (r, plan) -> property (postconditionHolds pc r plan)
                Left e ->
                  counterexample (show e) $
                    errorCode e `elem` [DoesNotFit, HostsTooLarge]

propertiesSpec :: Spec
propertiesSpec = describe "Propiedades (QuickCheck, 1000 casos cada una)" $ do
  describe "postcondiciones" $
    mapM_
      (\pc -> it (postconditionName pc) (postconditionProperty pc))
      postconditions

  it "todas las postcondiciones juntas (checkPostconditions)" $
    withMaxSuccess 1000 $
      forAll genRawRequest $ \raw -> case planFor raw of
        Right (r, plan) -> checkPostconditions r plan === Right plan
        Left e -> property (errorCode e `elem` [DoesNotFit, HostsTooLarge])

  it "cabe si y solo si la suma de bloques no excede la base (asignación óptima)" $
    withMaxSuccess 1000 $
      forAll genRawRequest $ \raw -> case validateRequest raw of
        Left e -> counterexample (show e) False
        Right r ->
          let base = requestBase r
              bits = map (sizedHostBits . sizeRequirement) (requestRequirements r)
              eachFits = all (<= 32 - blockPrefix base) bits
              needed = sum (map (\h -> 2 ^ h) bits) :: Integer
              expected = eachFits && needed <= blockSize base
           in isRight (planRequest r) === expected

  it "DOES_NOT_FIT siempre ocurre con 0 direcciones libres" $
    withMaxSuccess 1000 $
      forAll genRawRequest $ \raw -> case planFor raw of
        Left e
          | errorCode e == DoesNotFit ->
              counterexample (errorMessage e) $
                "ya no quedan direcciones libres" `isSuffixOfStr` errorMessage e
        _ -> property True

  it "determinismo: la misma entrada produce la misma salida" $
    withMaxSuccess 1000 $
      forAll genRawRequest $ \raw ->
        let bytes = BL.toStrict (encode (rawRequestToJson raw))
         in processRequest bytes === processRequest bytes

  it "la tubería JSON coincide con el cálculo directo" $
    withMaxSuccess 1000 $
      forAll genRawRequest $ \raw ->
        let outcome = processRequest (BL.toStrict (encode (rawRequestToJson raw)))
         in case planFor raw of
              Right (_, plan) -> outcome === Outcome 0 (encodePlan plan)
              Left e -> outcome === Outcome 1 (encodeError e)

  it "la decodificación conserva la solicitud" $
    withMaxSuccess 1000 $
      forAll genRawRequest $ \raw ->
        decodeRequest (BL.toStrict (encode (rawRequestToJson raw))) === Right raw
  where
    isSuffixOfStr suffix s = reverse suffix == take (length suffix) (reverse s)

-- ---------------------------------------------------------------------------
-- Fixtures del contrato
-- ---------------------------------------------------------------------------

-- | Busca contracts/fixtures. Con `cabal test` el directorio de trabajo es
-- engine/, así que la ruta normal es ../contracts/fixtures. Se puede forzar
-- con la variable VLSM_FIXTURES_DIR.
findFixturesDir :: IO FilePath
findFixturesDir = do
  override <- lookupEnv "VLSM_FIXTURES_DIR"
  let candidates =
        maybe [] pure override
          ++ ["../contracts/fixtures", "contracts/fixtures", "../../contracts/fixtures"]
  found <- firstExisting candidates
  pure (maybe "../contracts/fixtures" id found)
  where
    firstExisting [] = pure Nothing
    firstExisting (d : ds) = do
      r <- try (BS.readFile (d ++ "/empresa.request.json")) :: IO (Either IOException BS.ByteString)
      either (const (firstExisting ds)) (const (pure (Just d))) r

fixturesSpec :: FilePath -> Spec
fixturesSpec dir = describe ("Fixtures del contrato (" ++ dir ++ ")") $ do
  fixture "empresa" 0
  fixture "crecimiento" 0
  fixture "no-cabe" 1
  where
    fixture :: String -> Int -> Spec
    fixture name exitCode = it (name ++ " (exit " ++ show exitCode ++ ")") $ do
      request <- BS.readFile (dir ++ "/" ++ name ++ ".request.json")
      expectedBytes <- BS.readFile (dir ++ "/" ++ name ++ ".response.json")
      let outcome = processRequest request
          actual = decode (outcomeBody outcome) :: Maybe Value
          expected = decodeStrict expectedBytes :: Maybe Value
      isJust expected `shouldBe` True
      actual `shouldBe` expected
      outcomeExitCode outcome `shouldBe` exitCode

-- ---------------------------------------------------------------------------
-- Unitarias
-- ---------------------------------------------------------------------------

unitSpec :: Spec
unitSpec = do
  describe "IPv4 estricta" $ do
    it "acepta direcciones válidas" $ do
      fmap renderIPv4 (parseIPv4 "0.0.0.0") `shouldBe` Just "0.0.0.0"
      fmap renderIPv4 (parseIPv4 "255.255.255.255") `shouldBe` Just "255.255.255.255"
      fmap renderIPv4 (parseIPv4 "192.168.50.10") `shouldBe` Just "192.168.50.10"
    it "rechaza ceros a la izquierda" $ do
      parseIPv4 "010.0.0.1" `shouldSatisfy` isNothing
      parseIPv4 "10.0.0.01" `shouldSatisfy` isNothing
      parseIPv4 "10.00.0.1" `shouldSatisfy` isNothing
    it "rechaza el octeto 256" $
      parseIPv4 "10.0.256.1" `shouldSatisfy` isNothing
    it "rechaza formas incompletas o con basura" $
      mapM_
        (\s -> parseIPv4 s `shouldSatisfy` isNothing)
        ["1.2.3", "1.2.3.4.5", "1..2.3", "", " 1.2.3.4", "1.2.3.4 ", "+1.2.3.4", "1.2.3.a", "1.2.3.-1"]
    it "rechaza prefijos con ceros a la izquierda o mayores que 32" $ do
      parseCidr "10.0.0.0/08" `shouldSatisfy` isNothing
      parseCidr "10.0.0.0/33" `shouldSatisfy` isNothing
      parseCidr "10.0.0.0" `shouldSatisfy` isNothing
      fmap snd (parseCidr "10.0.0.0/8") `shouldBe` Just 8
    it "la base con octeto inválido da INVALID_BASE" $ do
      run (simpleRequest "010.0.0.0/8" [req "A" 3])
        `shouldFailWith` (1, "INVALID_BASE", Nothing, Just "baseNetwork")
      run (simpleRequest "10.0.256.0/24" [req "A" 3])
        `shouldFailWith` (1, "INVALID_BASE", Nothing, Just "baseNetwork")

  describe "Red base" $ do
    it "no alineada: sugiere la correcta" $
      run (simpleRequest "10.20.1.0/16" [req "A" 3])
        `shouldFailWith` ( 1
                         , "INVALID_BASE"
                         , Just "La red base no está alineada: ¿quisiste decir 10.20.0.0/16?"
                         , Just "baseNetwork"
                         )
    it "prefijo /31 se rechaza" $
      run (simpleRequest "10.0.0.0/31" [req "A" 1])
        `shouldFailWith` ( 1
                         , "INVALID_BASE"
                         , Just "La red base debe tener prefijo /30 o menor"
                         , Just "baseNetwork"
                         )
    it "prefijo /32 se rechaza" $
      run (simpleRequest "10.0.0.1/32" [req "A" 1])
        `shouldFailWith` (1, "INVALID_BASE", Just "La red base debe tener prefijo /30 o menor", Just "baseNetwork")
    it "/30 alineada es válida" $
      outcomeExitCode (run (simpleRequest "10.0.0.4/30" [req "A" 2])) `shouldBe` 0

  describe "Nombres" $ do
    it "duplicados tras normalizar (recortar, colapsar, minúsculas)" $
      run (simpleRequest "10.0.0.0/24" [req "Sala  De Juntas" 3, req "Ventas" 5, req " sala de   JUNTAS " 3])
        `shouldFailWith` ( 1
                         , "DUPLICATE_NAME"
                         , Just "El nombre \" sala de   JUNTAS \" está repetido"
                         , Just "requirements[2].name"
                         )
    it "normalizeName" $
      normalizeName "  Sector   Norte\tA " `shouldBe` "sector norte a"
    it "nombre vacío es INVALID_INPUT" $
      run (simpleRequest "10.0.0.0/24" [req "" 3])
        `shouldFailWith` (2, "INVALID_INPUT", Nothing, Just "requirements[0].name")
    it "nombre solo con espacios es INVALID_INPUT" $
      run (simpleRequest "10.0.0.0/24" [req "Ventas" 3, req "   \t " 3])
        `shouldFailWith` (2, "INVALID_INPUT", Just "El nombre no puede estar vacío", Just "requirements[1].name")
    it "nombre de 65 caracteres es INVALID_INPUT" $
      run (simpleRequest "10.0.0.0/24" [req (replicate 65 'a') 3])
        `shouldFailWith` (2, "INVALID_INPUT", Nothing, Just "requirements[0].name")
    it "nombre de 64 caracteres es válido" $
      outcomeExitCode (run (simpleRequest "10.0.0.0/24" [req (replicate 64 'a') 3])) `shouldBe` 0

  describe "Dimensionamiento" $ do
    it "hosts 1 y 2 dan /30" $ do
      prefixesOf (RawRequest "10.0.0.0/24" Nothing [RawRequirement "A" 1 Nothing]) `shouldBe` Right [30]
      prefixesOf (RawRequest "10.0.0.0/24" Nothing [RawRequirement "A" 2 Nothing]) `shouldBe` Right [30]
      prefixesOf (RawRequest "10.0.0.0/24" Nothing [RawRequirement "A" 3 Nothing]) `shouldBe` Right [29]
    it "hosts con holgura usa techo entero" $ do
      plannedHosts 25 50 `shouldBe` 38
      plannedHosts 5 50 `shouldBe` 8
      plannedHosts 100 0 `shouldBe` 100
      plannedHosts 1 1 `shouldBe` 2
      plannedHosts 45 30 `shouldBe` 59
    it "la holgura del requerimiento manda sobre la global" $ do
      let raw =
            RawRequest
              "10.0.0.0/24"
              (Just 50)
              [RawRequirement "Enlace" 2 (Just 0), RawRequirement "Oficina" 2 Nothing]
      fmap (map subnetPlanned . planSubnets . snd) (planFor raw) `shouldBe` Right [3, 2]
      prefixesOf raw `shouldBe` Right [29, 30]
    it "sin holgura global ni propia se usa 0" $
      fmap (map subnetPlanned . planSubnets . snd) (planFor (RawRequest "10.0.0.0/24" Nothing [RawRequirement "A" 7 Nothing]))
        `shouldBe` Right [7]
    it "un bloque igual a toda la base sí cabe" $
      prefixesOf (RawRequest "10.0.0.0/24" Nothing [RawRequirement "A" 254 Nothing]) `shouldBe` Right [24]

  describe "HOSTS_TOO_LARGE" $ do
    it "un bloque mayor que la base" $
      run (simpleRequest "10.0.0.0/24" [req "A" 3, req "Grande" 300])
        `shouldFailWith` ( 1
                         , "HOSTS_TOO_LARGE"
                         , Just "\"Grande\" necesita un /23 (512 direcciones) y la red base 10.0.0.0/24 solo tiene 256"
                         , Just "requirements[1].hosts"
                         )
    it "hosts enormes no desbordan" $
      run (simpleRequest "10.0.0.0/24" [req "A" (10 ^ (40 :: Int))])
        `shouldFailWith` (1, "HOSTS_TOO_LARGE", Nothing, Just "requirements[0].hosts")
    it "la holgura puede volver demasiado grande un requerimiento" $
      run (object ["baseNetwork" .= ("10.0.0.0/24" :: String), "growthPercent" .= (300 :: Int), "requirements" .= [req "A" 100]])
        `shouldFailWith` (1, "HOSTS_TOO_LARGE", Nothing, Just "requirements[0].hosts")

  describe "DOES_NOT_FIT" $
    it "mensaje y campo con el índice de entrada" $
      run (simpleRequest "10.0.0.0/26" [req "A" 2, req "B" 30, req "C" 30])
        `shouldFailWith` ( 1
                         , "DOES_NOT_FIT"
                         , Just "No cabe \"A\": necesita un /30 (4 direcciones) y ya no quedan direcciones libres"
                         , Just "requirements[0]"
                         )

  describe "Asignación" $ do
    it "orden estable: empates en orden de entrada" $ do
      let raw = RawRequest "10.0.0.0/24" Nothing [RawRequirement n 5 Nothing | n <- ["C", "A", "B"]]
      fmap (map subnetName . planSubnets . snd) (planFor raw) `shouldBe` Right ["C", "A", "B"]
    it "libres como bloques CIDR máximos en orden ascendente" $ do
      let raw = RawRequest "10.0.0.0/24" Nothing [RawRequirement "A" 2 Nothing]
      fmap (map renderBlock . planFree . snd) (planFor raw)
        `shouldBe` Right ["10.0.0.4/30", "10.0.0.8/29", "10.0.0.16/28", "10.0.0.32/27", "10.0.0.64/26", "10.0.0.128/25"]
    it "decomposeRange" $
      map renderBlock (decomposeRange 0xC0A832E0 0xC0A83300) `shouldBe` ["192.168.50.224/27"]

  describe "Porcentajes (enteros, mitades hacia arriba)" $ do
    it "casos de los fixtures" $ do
      percentHundredths 224 256 `shouldBe` 8750
      percentHundredths 174 224 `shouldBe` 7768
      percentHundredths 440 512 `shouldBe` 8594
      percentHundredths 260 440 `shouldBe` 5909
    it "mitad exacta redondea hacia arriba" $ do
      percentHundredths 1 32 `shouldBe` 313 -- 3.125 → 3.13
      percentHundredths 1 3 `shouldBe` 3333
      percentHundredths 2 3 `shouldBe` 6667

  describe "Entrada malformada y códigos de salida" $ do
    it "JSON malformado: exit 2" $
      processRequest "{bad" `shouldFailWith` (2, "INVALID_INPUT", Nothing, Nothing)
    it "entrada vacía: exit 2" $
      processRequest "" `shouldFailWith` (2, "INVALID_INPUT", Nothing, Nothing)
    it "campo desconocido: exit 2" $
      run (object ["baseNetwork" .= ("10.0.0.0/24" :: String), "dhcp" .= True, "requirements" .= [req "A" 3]])
        `shouldFailWith` (2, "INVALID_INPUT", Nothing, Nothing)
    it "campo desconocido en un requerimiento: exit 2" $
      run (simpleRequest "10.0.0.0/24" [object ["name" .= ("A" :: String), "hosts" .= (3 :: Int), "kind" .= ("lan" :: String)]])
        `shouldFailWith` (2, "INVALID_INPUT", Nothing, Just "requirements[0]")
    it "falta hosts: exit 2" $
      run (simpleRequest "10.0.0.0/24" [object ["name" .= ("A" :: String)]])
        `shouldFailWith` (2, "INVALID_INPUT", Nothing, Just "requirements[0].hosts")
    it "hosts 0: exit 2" $
      run (simpleRequest "10.0.0.0/24" [req "A" 0])
        `shouldFailWith` (2, "INVALID_INPUT", Nothing, Just "requirements[0].hosts")
    it "hosts fraccionario: exit 2" $
      run (simpleRequest "10.0.0.0/24" [object ["name" .= ("A" :: String), "hosts" .= (2.5 :: Double)]])
        `shouldFailWith` (2, "INVALID_INPUT", Nothing, Just "requirements[0].hosts")
    it "holgura 301: exit 2" $
      run (object ["baseNetwork" .= ("10.0.0.0/24" :: String), "growthPercent" .= (301 :: Int), "requirements" .= [req "A" 3]])
        `shouldFailWith` (2, "INVALID_INPUT", Nothing, Just "growthPercent")
    it "holgura negativa del requerimiento: exit 2" $
      run (simpleRequest "10.0.0.0/24" [object ["name" .= ("A" :: String), "hosts" .= (3 :: Int), "growthPercent" .= (-1 :: Int)]])
        `shouldFailWith` (2, "INVALID_INPUT", Nothing, Just "requirements[0].growthPercent")
    it "sin requerimientos: exit 2" $
      run (simpleRequest "10.0.0.0/24" [])
        `shouldFailWith` (2, "INVALID_INPUT", Nothing, Just "requirements")
    it "más de 256 requerimientos: exit 2" $
      run (simpleRequest "10.0.0.0/8" [req ("R" ++ show i) 2 | i <- [1 .. 257 :: Int]])
        `shouldFailWith` (2, "INVALID_INPUT", Nothing, Just "requirements")
    it "256 requerimientos sí se aceptan" $
      outcomeExitCode (run (simpleRequest "10.0.0.0/8" [req ("R" ++ show i) 2 | i <- [1 .. 256 :: Int]])) `shouldBe` 0
    it "baseNetwork que no es cadena: exit 2" $
      run (object ["baseNetwork" .= (5 :: Int), "requirements" .= [req "A" 3]])
        `shouldFailWith` (2, "INVALID_INPUT", Nothing, Just "baseNetwork")

  describe "Postcondiciones detectan planes incorrectos" $
    it "un traslape produce INTERNAL_ERROR" $ do
      let raw = RawRequest "10.0.0.0/24" Nothing [RawRequirement "A" 2 Nothing, RawRequirement "B" 2 Nothing]
      case planFor raw of
        Left e -> expectationFailure (show e)
        Right (r, plan) -> do
          let broken = plan {planSubnets = map (\s -> s {subnetBlock = Block 0x0A000000 30}) (planSubnets plan)}
          fmap errorCode (either Just (const Nothing) (checkPostconditions r broken)) `shouldBe` Just InternalError
          exitCodeFor InternalError `shouldBe` 3
