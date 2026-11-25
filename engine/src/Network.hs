-- | Bloques CIDR: tamaño, alineación, máscaras y descomposición de rangos.
--
-- Módulo puro: solo aritmética entera sobre 'Integer', sin flotantes, así los
-- resultados son exactos y deterministas.
module Network
  ( Block (..)
  , mkBlock
  , blockSize
  , sizeForPrefix
  , blockStart
  , blockEnd
  , isAligned
  , alignDown
  , overlaps
  , contains
  , parentBlock
  , usableAddresses
  , maskAddress
  , wildcardAddress
  , networkAddress
  , firstHostAddress
  , lastHostAddress
  , broadcastAddress
  , renderBlock
  , hostBitsFor
  , decomposeRange
  , complementBlocks
  ) where

import Data.List (sortOn, unfoldr)
import IPv4

-- | Un bloque CIDR: dirección de red y prefijo.
--
-- Es un tipo algebraico de producto (registro): agrupa dos valores. Los
-- campos son de solo lectura; "modificar" un bloque significa construir otro.
data Block = Block
  { blockNetwork :: Integer -- ^ dirección de red como entero
  , blockPrefix :: Int -- ^ longitud del prefijo, de 0 a 32
  }
  deriving (Eq, Ord, Show)

-- | Constructor inteligente: prefijo en rango, red dentro de IPv4 y alineada.
mkBlock :: Integer -> Int -> Maybe Block
mkBlock net p
  | p < 0 || p > 32 = Nothing
  | net < 0 || net >= addressSpace = Nothing
  | not (isAligned candidate) = Nothing
  | otherwise = Just candidate
  where
    candidate = Block net p

-- | Número de direcciones de un prefijo: 2^(32 − p).
sizeForPrefix :: Int -> Integer
sizeForPrefix p = 2 ^ (32 - p)

blockSize :: Block -> Integer
blockSize = sizeForPrefix . blockPrefix -- composición: primero el prefijo, luego el tamaño

-- | Inicio (inclusivo) y fin (exclusivo) del bloque: el intervalo [inicio, fin).
blockStart, blockEnd :: Block -> Integer
blockStart = blockNetwork
blockEnd b = blockStart b + blockSize b

-- | Un bloque está alineado si su dirección de red es múltiplo de su tamaño.
isAligned :: Block -> Bool
isAligned b = blockNetwork b `mod` blockSize b == 0

-- | El bloque alineado con el mismo prefijo que contiene la dirección dada.
-- Se usa para sugerir la red base correcta.
alignDown :: Block -> Block
alignDown b = b {blockNetwork = blockNetwork b - blockNetwork b `mod` blockSize b}

-- | Dos intervalos semiabiertos se traslapan si cada uno empieza antes de que
-- termine el otro.
overlaps :: Block -> Block -> Bool
overlaps a b = blockStart a < blockEnd b && blockStart b < blockEnd a

-- | @contains exterior interior@: el interior cae completo dentro del exterior.
contains :: Block -> Block -> Bool
contains outer inner =
  blockStart outer <= blockStart inner && blockEnd inner <= blockEnd outer

-- | El bloque alineado del doble de tamaño que contiene a este (prefijo − 1).
-- 'Maybe' porque un /0 no tiene padre.
parentBlock :: Block -> Maybe Block
parentBlock b
  | blockPrefix b <= 0 = Nothing
  | otherwise = Just (alignDown (Block (blockNetwork b) (blockPrefix b - 1)))

-- | Direcciones utilizables: el tamaño menos la de red y la de broadcast.
usableAddresses :: Block -> Integer
usableAddresses b = blockSize b - 2

-- | Convierte un entero en dirección. Los valores que llegan aquí siempre
-- están en [0, 2^32) porque salen de bloques válidos; 'wrapIPv4' es total
-- (reduce módulo 2^32), así que no hace falta ninguna función parcial.
toAddress :: Integer -> IPv4
toAddress = wrapIPv4

maskAddress, wildcardAddress, networkAddress, firstHostAddress,
  lastHostAddress, broadcastAddress :: Block -> IPv4
-- Máscara: los primeros p bits en 1, es decir 2^32 − tamaño.
maskAddress b = toAddress (addressSpace - blockSize b)
-- Comodín (wildcard): el complemento de la máscara, tamaño − 1.
wildcardAddress b = toAddress (blockSize b - 1)
networkAddress = toAddress . blockStart
firstHostAddress b = toAddress (blockStart b + 1)
lastHostAddress b = toAddress (blockEnd b - 2)
broadcastAddress b = toAddress (blockEnd b - 1)

-- | Notación CIDR, por ejemplo "10.20.0.0/16".
renderBlock :: Block -> String
renderBlock b = renderIPv4 (networkAddress b) ++ "/" ++ show (blockPrefix b)

-- | Bits de host del bloque más chico cuyas direcciones utilizables alcanzan:
-- el menor h ≥ 2 con 2^h − 2 ≥ n. El prefijo es 32 − h.
--
-- 'until' es una función de orden superior: aplica (+1) hasta que el
-- predicado se cumple. Puede devolver h > 32 cuando n no cabe ni en todo
-- IPv4; quien llama decide qué hacer (HOSTS_TOO_LARGE).
hostBitsFor :: Integer -> Int
hostBitsFor n = until fits (+ 1) 2
  where
    fits h = (2 :: Integer) ^ h - 2 >= n

-- | Descompone el rango [a, b) en los bloques CIDR alineados más grandes
-- posibles, en orden ascendente.
--
-- 'unfoldr' es el dual de un pliegue: a partir de una semilla (el cursor)
-- genera la lista paso a paso, hasta que la función devuelve Nothing.
decomposeRange :: Integer -> Integer -> [Block]
decomposeRange from to = unfoldr step from
  where
    step cursor
      | cursor >= to = Nothing
      | otherwise =
          let b = largestBlockAt cursor (to - cursor)
           in Just (b, blockEnd b)

-- | El bloque alineado más grande que empieza en @a@ y mide como mucho @room@.
largestBlockAt :: Integer -> Integer -> Block
largestBlockAt a room = Block a (32 - hostBits)
  where
    -- Se busca el mayor h ≤ 32 tal que a sea múltiplo de 2^h y 2^h ≤ room.
    candidates = [h | h <- [32, 31 .. 0], a `mod` (2 ^ h) == 0, 2 ^ h <= room]
    hostBits = case candidates of
      (h : _) -> h
      [] -> 0 -- room ≥ 1 y h = 0 siempre cumple; caso solo por totalidad

-- | Espacio libre de la base: el complemento de los bloques asignados,
-- descompuesto en bloques CIDR máximos y en orden de dirección.
complementBlocks :: Block -> [Block] -> [Block]
complementBlocks base used = concatMap (uncurry decomposeRange) gaps
  where
    sorted = sortOn blockStart used
    -- Pares (inicio, fin) de cada hueco: entre el fin de un bloque y el
    -- inicio del siguiente, más el tramo final hasta el fin de la base.
    starts = blockStart base : map blockEnd sorted
    ends = map blockStart sorted ++ [blockEnd base]
    gaps = filter (uncurry (<)) (zip starts ends)
