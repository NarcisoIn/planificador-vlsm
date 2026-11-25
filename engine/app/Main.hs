-- | Punto de entrada de la línea de comandos.
--
-- Este es el único lugar con efectos (IO): leer stdin, escribir stdout y
-- terminar con un código de salida. Todo el cálculo está en la función pura
-- 'processRequest'; aquí solo se conecta con el mundo exterior. Separar el
-- núcleo puro de la "cáscara" de E/S es el patrón central del proyecto.
module Main (main) where

import Control.Exception (SomeException, evaluate, try)
import qualified Data.ByteString as BS
import qualified Data.ByteString.Lazy as BL
import qualified Data.ByteString.Lazy.Char8 as BLC
import Json (Outcome (..), errorOutcome, processRequest)
import System.Environment (getArgs)
import System.Exit (ExitCode (..), exitWith)
import System.IO (hPutStrLn, stderr)
import Types (ErrorCode (..), engineVersion, mkError)

main :: IO ()
main = getArgs >>= dispatch

-- | Pattern matching sobre la lista de argumentos: cada forma válida tiene
-- su propia ecuación y cualquier otra cae en la última.
dispatch :: [String] -> IO ()
dispatch ["--version"] = putStrLn engineVersion
dispatch ["plan"] = BS.getContents >>= runPlan
dispatch _ = do
  hPutStrLn stderr "Uso: engine plan < solicitud.json\n     engine --version"
  emit (errorOutcome (mkError InvalidInput Nothing "Argumentos inválidos: use \"engine plan\" o \"engine --version\""))

-- | Ejecuta la función pura y escribe su resultado.
--
-- Como Haskell es perezoso, el cálculo ocurre al consumir los bytes. Se
-- fuerza dentro de 'try' (midiendo la longitud de la salida) para que
-- cualquier falla inesperada se convierta en INTERNAL_ERROR con código 3, en
-- lugar de un mensaje del runtime.
runPlan :: BS.ByteString -> IO ()
runPlan input = do
  result <- try (evaluate (forceOutcome (processRequest input)))
  emit (either internal id result)
  where
    forceOutcome o = BL.length (outcomeBody o) `seq` outcomeExitCode o `seq` o
    internal :: SomeException -> Outcome
    internal _ = errorOutcome (mkError InternalError Nothing "Error interno del motor")

-- | Escribe el JSON en stdout (con salto de línea final) y sale con su código.
emit :: Outcome -> IO ()
emit (Outcome code body) = do
  BL.putStr body
  BLC.putStr (BLC.pack "\n")
  exitWith (if code == 0 then ExitSuccess else ExitFailure code)
