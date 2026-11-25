-- | Direcciones IPv4: análisis estricto y representación en texto.
--
-- Todo el módulo es puro: ninguna función hace E/S ni lanza excepciones.
-- Los errores de formato se expresan con 'Maybe' (ausencia de valor) en lugar
-- de excepciones, así quien llama está obligado por el sistema de tipos a
-- manejar el caso inválido.
module IPv4
  ( IPv4
  , addressSpace
  , mkIPv4
  , wrapIPv4
  , ipv4ToInteger
  , parseIPv4
  , renderIPv4
  , parseCidr
  , splitOn
  ) where

import Data.Char (isDigit, ord)
import Data.List (intercalate)

-- | Una dirección IPv4 como entero de 32 bits sin signo.
--
-- Es un @newtype@: un tipo nuevo con costo cero en ejecución. El constructor
-- no se exporta (tipo abstracto), así que la única forma de obtener un 'IPv4'
-- es con 'mkIPv4' o 'parseIPv4', que garantizan la invariante 0 ≤ n < 2^32.
-- Se usa 'Integer' (precisión arbitraria) para que la aritmética de rangos,
-- como "fin exclusivo = 2^32", nunca se desborde.
newtype IPv4 = IPv4 Integer
  deriving (Eq, Ord, Show)

-- | Tamaño total del espacio IPv4: 2^32 direcciones.
addressSpace :: Integer
addressSpace = 2 ^ (32 :: Int)

-- | Constructor inteligente: solo acepta enteros dentro del espacio IPv4.
mkIPv4 :: Integer -> Maybe IPv4
mkIPv4 n
  | n >= 0 && n < addressSpace = Just (IPv4 n)
  | otherwise = Nothing

-- | Constructor total: reduce el entero módulo 2^32. Se usa solo con valores
-- que ya se sabe que están en rango; nunca falla.
wrapIPv4 :: Integer -> IPv4
wrapIPv4 n = IPv4 (n `mod` addressSpace)

-- | Proyección al entero subyacente.
ipv4ToInteger :: IPv4 -> Integer
ipv4ToInteger (IPv4 n) = n

-- | Parte una cadena por un separador.
--
-- Es un pliegue a la derecha ('foldr'), una función de orden superior que
-- recibe la función que combina cada carácter con el resultado parcial.
-- Siempre devuelve al menos un elemento, así que no hay casos parciales.
splitOn :: Char -> String -> [String]
splitOn sep = foldr step [""]
  where
    step c acc@(current : rest)
      | c == sep = "" : acc
      | otherwise = (c : current) : rest
    -- Este caso nunca ocurre porque el acumulador empieza con [""] y cada
    -- paso devuelve una lista no vacía, pero se escribe para que el pattern
    -- matching sea exhaustivo y la función sea total.
    step c [] = [[c] | c /= sep]

-- | Convierte una cadena de dígitos decimales en número, sin ceros a la
-- izquierda (salvo el propio "0") y con un máximo de dígitos.
--
-- Se compone de guardas: cada una descarta un caso inválido. 'foldl'' es un
-- pliegue estricto a la izquierda que acumula el valor dígito por dígito.
parseDecimal :: Int -> String -> Maybe Integer
parseDecimal maxDigits s
  | null s = Nothing
  | length s > maxDigits = Nothing
  | not (all isDigit s) = Nothing
  | length s > 1 && take 1 s == "0" = Nothing -- cero a la izquierda
  | otherwise = Just (foldl' (\acc c -> acc * 10 + toInteger (ord c - ord '0')) 0 s)

-- | Un octeto válido: 0 a 255, sin ceros a la izquierda.
parseOctet :: String -> Maybe Integer
parseOctet s = do
  -- Notación do en la mónada Maybe: si un paso da Nothing, todo da Nothing.
  n <- parseDecimal 3 s
  if n <= 255 then Just n else Nothing

-- | Análisis estricto de una IPv4: exactamente 4 octetos de 0 a 255 separados
-- por puntos, sin ceros a la izquierda ni espacios.
parseIPv4 :: String -> Maybe IPv4
parseIPv4 s = case splitOn '.' s of
  -- Pattern matching sobre la forma de la lista: solo una lista de
  -- exactamente cuatro partes es aceptable.
  [a, b, c, d] -> do
    octets <- traverse parseOctet [a, b, c, d]
    -- 'traverse' aplica parseOctet a cada parte y falla si alguna falla.
    mkIPv4 (foldl' (\acc o -> acc * 256 + o) 0 octets)
  _ -> Nothing

-- | Representación con puntos, por ejemplo "192.168.50.0".
--
-- Composición de funciones: se obtienen los cuatro octetos con divisiones
-- enteras y luego se unen con puntos.
renderIPv4 :: IPv4 -> String
renderIPv4 (IPv4 n) = intercalate "." (map (show . octet) [3, 2, 1, 0])
  where
    octet :: Int -> Integer
    octet k = (n `div` (256 ^ k)) `mod` 256

-- | Análisis de notación CIDR "a.b.c.d/p" con prefijo de 0 a 32, sin ceros a
-- la izquierda en el prefijo. No comprueba la alineación ni el límite de /30:
-- esas son reglas de dominio que viven en "Validate".
parseCidr :: String -> Maybe (IPv4, Int)
parseCidr s = case splitOn '/' s of
  [addr, pfx] -> do
    ip <- parseIPv4 addr
    p <- parseDecimal 2 pfx
    if p <= 32 then Just (ip, fromInteger p) else Nothing
  _ -> Nothing
