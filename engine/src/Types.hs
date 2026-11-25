-- | Tipos del dominio: solicitud, plan y errores.
--
-- Aquí casi todo son tipos algebraicos de datos (ADT): tipos suma, que
-- enumeran alternativas ('ErrorCode'), y tipos producto o registros, que
-- agrupan campos ('Subnet', 'Plan'). El compilador verifica que cada
-- pattern matching sobre ellos cubra todos los casos.
module Types
  ( engineVersion
  , ErrorCode (..)
  , errorCodeName
  , exitCodeFor
  , EngineError (..)
  , mkError
  , RawRequirement (..)
  , RawRequest (..)
  , Requirement (..)
  , Request (..)
  , Subnet (..)
  , Summary (..)
  , Plan (..)
  , requirementField
  ) where

import Network (Block)

-- | Versión del motor; coincide con la del archivo .cabal.
engineVersion :: String
engineVersion = "0.1.0"

-- | Códigos de error del contrato. Tipo suma: un valor es exactamente una de
-- estas alternativas, sin cadenas sueltas que puedan escribirse mal.
data ErrorCode
  = InvalidInput
  | InvalidBase
  | DuplicateName
  | HostsTooLarge
  | DoesNotFit
  | InternalError
  deriving (Eq, Show, Enum, Bounded)

-- | Nombre del código tal como aparece en el JSON. Pattern matching
-- exhaustivo: si se agrega un código nuevo, -Wall avisa aquí.
errorCodeName :: ErrorCode -> String
errorCodeName InvalidInput = "INVALID_INPUT"
errorCodeName InvalidBase = "INVALID_BASE"
errorCodeName DuplicateName = "DUPLICATE_NAME"
errorCodeName HostsTooLarge = "HOSTS_TOO_LARGE"
errorCodeName DoesNotFit = "DOES_NOT_FIT"
errorCodeName InternalError = "INTERNAL_ERROR"

-- | Código de salida del proceso para cada error (contracts/README.md):
-- 1 error de dominio, 2 entrada malformada o fuera de rango, 3 error interno.
-- El éxito (0) no pasa por aquí.
exitCodeFor :: ErrorCode -> Int
exitCodeFor InvalidInput = 2
exitCodeFor InternalError = 3
exitCodeFor InvalidBase = 1
exitCodeFor DuplicateName = 1
exitCodeFor HostsTooLarge = 1
exitCodeFor DoesNotFit = 1

-- | Un error del motor: código, mensaje en español y campo culpable opcional.
data EngineError = EngineError
  { errorCode :: ErrorCode
  , errorMessage :: String
  , errorField :: Maybe String
  }
  deriving (Eq, Show)

mkError :: ErrorCode -> Maybe String -> String -> EngineError
mkError code field message = EngineError code message field

-- | Ruta del campo de un requerimiento: "requirements[i]" o
-- "requirements[i].<sub>". El índice es el de la entrada original.
requirementField :: Int -> Maybe String -> String
requirementField i sub = "requirements[" ++ show i ++ "]" ++ maybe "" ('.' :) sub

-- | Requerimiento tal como llega del JSON: con los tipos correctos pero sin
-- validar rangos ni reglas de dominio.
data RawRequirement = RawRequirement
  { rawName :: String
  , rawHosts :: Integer
  , rawGrowth :: Maybe Integer
  }
  deriving (Eq, Show)

-- | Solicitud tal como llega del JSON. 'Maybe' expresa que la holgura global
-- es opcional: el tipo documenta la regla y obliga a tratar su ausencia.
data RawRequest = RawRequest
  { rawBase :: String
  , rawGlobalGrowth :: Maybe Integer
  , rawRequirements :: [RawRequirement]
  }
  deriving (Eq, Show)

-- | Requerimiento validado: ya tiene su índice original y la holgura efectiva
-- (la propia, si no la global, si no 0).
data Requirement = Requirement
  { reqIndex :: Int
  , reqName :: String
  , reqHosts :: Integer
  , reqGrowth :: Integer
  }
  deriving (Eq, Show)

-- | Solicitud validada: base alineada con prefijo ≤ /30 y nombres únicos.
-- Que un valor de este tipo exista ya es una prueba de que pasó la validación.
data Request = Request
  { requestBase :: Block
  , requestRequirements :: [Requirement]
  }
  deriving (Eq, Show)

-- | Una subred asignada.
data Subnet = Subnet
  { subnetIndex :: Int -- ^ índice del requerimiento en la entrada original
  , subnetName :: String
  , subnetRequested :: Integer -- ^ hosts pedidos
  , subnetPlanned :: Integer -- ^ hosts con holgura
  , subnetBlock :: Block
  }
  deriving (Eq, Show)

-- | Resumen numérico. Los porcentajes se guardan en centésimas (enteros),
-- por ejemplo 8750 significa 87.50 %.
data Summary = Summary
  { summaryTotal :: Integer
  , summaryAllocated :: Integer
  , summaryFree :: Integer
  , summaryUsageHundredths :: Integer
  , summaryEfficiencyHundredths :: Integer
  }
  deriving (Eq, Show)

-- | El plan completo: subredes en orden de asignación y bloques libres.
data Plan = Plan
  { planBase :: Block
  , planSubnets :: [Subnet]
  , planFree :: [Block]
  , planSummary :: Summary
  }
  deriving (Eq, Show)
