{-# LANGUAGE OverloadedStrings #-}

-- | Generadores de QuickCheck: solicitudes válidas (según el esquema y las
-- reglas de dominio) de tamaños variados. Una parte importante no cabe en su
-- red base, para ejercitar también DOES_NOT_FIT y HOSTS_TOO_LARGE.
module Generators
  ( genRawRequest
  , rawRequestToJson
  ) where

import Data.Aeson (Value, object, (.=))
import Test.QuickCheck
import Types

-- | Una solicitud cruda válida: base alineada con prefijo de /8 a /30,
-- de 1 a 40 requerimientos con nombres únicos y holguras opcionales.
genRawRequest :: Gen RawRequest
genRawRequest = do
  prefix <- frequency [(1, choose (8 :: Int, 15)), (4, choose (16, 24)), (3, choose (25, 30))]
  let size = 2 ^ (32 - prefix) :: Integer
      blocks = 2 ^ prefix :: Integer
  netIndex <- choose (0, blocks - 1)
  global <- genGrowth
  n <- frequency [(3, choose (1, 8)), (2, choose (9, 25)), (1, choose (26, 40))]
  -- Modo de la solicitud: holgada (casi siempre cabe), ajustada (a veces no
  -- cabe) o con un requerimiento más grande que la base (HOSTS_TOO_LARGE).
  mode <- frequency [(6, pure Roomy), (3, pure Tight), (1, pure Oversized)]
  oversizedAt <- choose (0, n - 1)
  reqs <- mapM (\i -> genRequirement mode size n (i == oversizedAt) i) [0 .. n - 1]
  pure
    RawRequest
      { rawBase = renderAddr (netIndex * size) ++ "/" ++ show prefix
      , rawGlobalGrowth = global
      , rawRequirements = reqs
      }

data Mode = Roomy | Tight | Oversized

-- | Holgura opcional, con sesgo hacia valores comunes.
genGrowth :: Gen (Maybe Integer)
genGrowth =
  frequency
    [ (3, pure Nothing)
    , (2, Just <$> elements [0, 10, 20, 25, 30, 50, 100])
    , (2, Just <$> choose (0, 300))
    ]

-- | Un requerimiento cuyo tamaño depende de la base y del modo. Con holgura
-- de hasta 300 % (×4) y el redondeo a potencia de dos (×2), un octavo de la
-- porción por requerimiento casi siempre cabe; la porción completa a veces no.
genRequirement :: Mode -> Integer -> Int -> Bool -> Int -> Gen RawRequirement
genRequirement mode baseSize n isOversized i = do
  let share = max 1 (baseSize `div` toInteger (max 1 n))
  hosts <- case mode of
    Oversized | isOversized -> choose (baseSize, baseSize * 4)
    Tight -> frequency [(1, choose (1, 2)), (4, choose (1, share))]
    _ -> frequency [(1, choose (1, 2)), (4, choose (1, max 1 (share `div` 8)))]
  growth <- genGrowth
  pure (RawRequirement ("Red " ++ show i) hosts growth)

renderAddr :: Integer -> String
renderAddr a =
  show (a `div` 16777216 `mod` 256) ++ "." ++ show (a `div` 65536 `mod` 256) ++ "."
    ++ show (a `div` 256 `mod` 256) ++ "." ++ show (a `mod` 256)

-- | Codifica una solicitud cruda como JSON, para probar la tubería completa.
rawRequestToJson :: RawRequest -> Value
rawRequestToJson r =
  object $
    ["baseNetwork" .= rawBase r, "requirements" .= map reqJson (rawRequirements r)]
      ++ maybe [] (\g -> ["growthPercent" .= g]) (rawGlobalGrowth r)
  where
    reqJson q =
      object $
        ["name" .= rawName q, "hosts" .= rawHosts q]
          ++ maybe [] (\g -> ["growthPercent" .= g]) (rawGrowth q)
