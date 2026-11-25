{-# LANGUAGE OverloadedStrings #-}

-- | Frontera JSON del motor: decodificación estricta de la solicitud,
-- codificación de la respuesta y la tubería completa como función pura.
--
-- 'processRequest' es una función de bytes a (código de salida, bytes): toda
-- la lógica del programa vive aquí y es pura, así se puede probar sin
-- procesos. "Main" solo conecta esta función con stdin y stdout.
module Json
  ( Outcome (..)
  , processRequest
  , decodeRequest
  , encodePlan
  , encodeError
  , errorOutcome
  ) where

import Data.Aeson
  ( Encoding
  , Result (..)
  , Value (..)
  , eitherDecodeStrict
  , fromJSON
  , pairs
  , (.=)
  )
import Data.Aeson.Encoding (encodingToLazyByteString, list, pair)
import qualified Data.Aeson.Key as Key
import qualified Data.Aeson.KeyMap as KeyMap
import qualified Data.ByteString as BS
import qualified Data.ByteString.Lazy as BL
import Data.Foldable (toList)
import IPv4 (renderIPv4)
import Network
import Types
import VLSM (planRequest)
import Validate (checkPostconditions, validateRequest)

-- | Resultado de procesar una solicitud: código de salida y cuerpo JSON.
data Outcome = Outcome
  { outcomeExitCode :: Int
  , outcomeBody :: BL.ByteString
  }
  deriving (Eq, Show)

-- | La tubería completa, como composición de etapas en la mónada 'Either':
-- decodificar → validar → planear → verificar postcondiciones. Cualquier
-- etapa puede devolver 'Left' y las siguientes ya no se ejecutan.
-- 'either' (pattern matching hecho función) elige cómo codificar cada caso.
processRequest :: BS.ByteString -> Outcome
processRequest input = either errorOutcome (Outcome 0 . encodePlan) result
  where
    result = do
      raw <- decodeRequest input
      req <- validateRequest raw
      plan <- planRequest req
      checkPostconditions req plan

-- | Respuesta de error con su código de salida.
errorOutcome :: EngineError -> Outcome
errorOutcome err = Outcome (exitCodeFor (errorCode err)) (encodeError err)

-- ---------------------------------------------------------------------------
-- Decodificación
-- ---------------------------------------------------------------------------

-- | Un decodificador que conoce la ruta del campo que está leyendo. Es solo
-- una función a 'Either': se componen con la notación do.
type Decoder a = Value -> Either EngineError a

invalid :: Maybe String -> String -> EngineError
invalid = mkError InvalidInput

-- | Decodifica la solicitud. Primero el JSON en sí (sintaxis) y después la
-- forma: objeto, claves conocidas, campos obligatorios y tipos.
decodeRequest :: BS.ByteString -> Either EngineError RawRequest
decodeRequest bytes = case eitherDecodeStrict bytes of
  Left _ -> Left (invalid Nothing "La solicitud no es JSON válido")
  Right value -> requestDecoder value

requestDecoder :: Decoder RawRequest
requestDecoder (Object o) = do
  checkKnownKeys Nothing ["baseNetwork", "growthPercent", "requirements"] o
  base <- required "baseNetwork" o >>= stringField "baseNetwork"
  growth <- optional "growthPercent" o (integerField "growthPercent")
  reqValues <- required "requirements" o >>= arrayField "requirements"
  reqs <- traverse (uncurry requirementDecoder) (zip [0 ..] reqValues)
  pure (RawRequest base growth reqs)
requestDecoder _ = Left (invalid Nothing "La solicitud debe ser un objeto JSON")

requirementDecoder :: Int -> Decoder RawRequirement
requirementDecoder i (Object o) = do
  checkKnownKeys (Just (requirementField i Nothing)) ["name", "hosts", "growthPercent"] o
  name <- requiredIn "name" >>= stringField (sub "name")
  hosts <- requiredIn "hosts" >>= integerField (sub "hosts")
  growth <- optional "growthPercent" o (integerField (sub "growthPercent"))
  pure (RawRequirement name hosts growth)
  where
    sub = requirementField i . Just
    requiredIn key = maybe (Left (missing (sub key))) Right (KeyMap.lookup (Key.fromString key) o)
requirementDecoder i _ =
  Left (invalid (Just field) ("El elemento " ++ field ++ " debe ser un objeto JSON"))
  where
    field = requirementField i Nothing

-- | Rechaza claves que el esquema no conoce (additionalProperties: false).
checkKnownKeys :: Maybe String -> [String] -> KeyMap.KeyMap Value -> Either EngineError ()
checkKnownKeys field known o =
  case filter (`notElem` known) (map Key.toString (KeyMap.keys o)) of
    [] -> Right ()
    (unknown : _) ->
      Left
        ( invalid field $
            "Campo desconocido \"" ++ unknown ++ "\""
              ++ maybe " en la solicitud" (" en " ++) field
        )

missing :: String -> EngineError
missing field = invalid (Just field) ("Falta el campo obligatorio " ++ field)

required :: String -> KeyMap.KeyMap Value -> Either EngineError Value
required key o = maybe (Left (missing key)) Right (KeyMap.lookup (Key.fromString key) o)

-- | Campo opcional: si no está, 'Nothing'; si está, se decodifica.
-- 'traverse' sobre 'Maybe' aplica el decodificador solo al caso 'Just'.
optional :: String -> KeyMap.KeyMap Value -> Decoder a -> Either EngineError (Maybe a)
optional key o decoder = traverse decoder (KeyMap.lookup (Key.fromString key) o)

stringField :: String -> Decoder String
stringField field v@(String _) = case fromJSON v of
  Success s -> Right s
  Error _ -> Left (invalid (Just field) (field ++ " debe ser una cadena de texto"))
stringField field _ = Left (invalid (Just field) (field ++ " debe ser una cadena de texto"))

-- | Entero JSON. Se acepta cualquier número sin parte fraccionaria (como pide
-- JSON Schema para "integer"); aeson rechaza exponentes desmesurados.
integerField :: String -> Decoder Integer
integerField field v@(Number _) = case fromJSON v of
  Success n -> Right n
  Error _ -> Left (notInteger field)
integerField field _ = Left (notInteger field)

notInteger :: String -> EngineError
notInteger field = invalid (Just field) (field ++ " debe ser un número entero")

arrayField :: String -> Decoder [Value]
arrayField _ (Array values) = Right (toList values)
arrayField field _ = Left (invalid (Just field) (field ++ " debe ser una lista"))

-- ---------------------------------------------------------------------------
-- Codificación
-- ---------------------------------------------------------------------------
-- Se usa 'pairs' (codificación directa) para que las claves salgan en el
-- mismo orden que en el contrato y la salida sea fácil de leer.

render :: Encoding -> BL.ByteString
render = encodingToLazyByteString

-- | Respuesta exitosa.
encodePlan :: Plan -> BL.ByteString
encodePlan plan =
  render . pairs $
    "ok" .= True
      <> "engineVersion" .= engineVersion
      <> pair "base" (pairs ("cidr" .= renderBlock base <> "totalAddresses" .= blockSize base))
      <> pair "subnets" (list subnetEncoding (planSubnets plan))
      <> "free" .= map renderBlock (planFree plan)
      <> pair "summary" (summaryEncoding (planSummary plan))
  where
    base = planBase plan

subnetEncoding :: Subnet -> Encoding
subnetEncoding s =
  pairs $
    "name" .= subnetName s
      <> "requestedHosts" .= subnetRequested s
      <> "plannedHosts" .= subnetPlanned s
      <> "cidr" .= renderBlock b
      <> "prefix" .= blockPrefix b
      <> "mask" .= ip maskAddress
      <> "wildcard" .= ip wildcardAddress
      <> "network" .= ip networkAddress
      <> "firstHost" .= ip firstHostAddress
      <> "lastHost" .= ip lastHostAddress
      <> "broadcast" .= ip broadcastAddress
      <> "usableAddresses" .= usableAddresses b
      <> "spareAddresses" .= (usableAddresses b - subnetPlanned s)
  where
    b = subnetBlock s
    -- Función de orden superior: recibe la función que calcula la dirección
    -- y la compone con 'renderIPv4'.
    ip f = renderIPv4 (f b)

summaryEncoding :: Summary -> Encoding
summaryEncoding s =
  pairs $
    "totalAddresses" .= summaryTotal s
      <> "allocatedAddresses" .= summaryAllocated s
      <> "freeAddresses" .= summaryFree s
      <> "baseUsagePercent" .= percent (summaryUsageHundredths s)
      <> "blockEfficiencyPercent" .= percent (summaryEfficiencyHundredths s)

-- | Centésimas a número decimal. El cálculo fue entero; aquí solo se cambia
-- la representación para el JSON (8594 → 85.94).
percent :: Integer -> Double
percent h = fromInteger h / 100

-- | Respuesta de error.
encodeError :: EngineError -> BL.ByteString
encodeError err =
  render . pairs $
    "ok" .= False
      <> pair
        "error"
        ( pairs $
            "code" .= errorCodeName (errorCode err)
              <> "message" .= errorMessage err
              <> maybe mempty ("field" .=) (errorField err)
        )
