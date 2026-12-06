@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"

REM ===== Settings (edit if needed) =====
set PGHOST=127.0.0.1
set PGPORT=5432
set PGUSER=postgres
set DBNAME=adam2
set PGCLIENTENCODING=UTF8
REM =====================================

echo ==============================================
echo   ADAM2 database one-click import
echo ==============================================
echo.

REM --- check files ---
for %%f in (schema.sql import.sql extras.sql molecules.csv peptide_records.csv bioactivities.csv source_texts.csv publications.csv record_publications.csv) do (
  if not exist "%%f" (
    echo [ERROR] Missing file: %%f
    echo Please unzip the WHOLE folder first, then run this .bat inside it.
    pause & exit /b 1
  )
)

REM --- find psql.exe (PATH first, then newest PostgreSQL in Program Files) ---
set PSQL=
for /f "delims=" %%i in ('where psql 2^>nul') do if not defined PSQL set "PSQL=%%i"
if not defined PSQL (
  for /d %%d in ("C:\Program Files\PostgreSQL\*") do if exist "%%d\bin\psql.exe" set "PSQL=%%d\bin\psql.exe"
)
if not defined PSQL (
  for /d %%d in ("C:\Program Files (x86)\PostgreSQL\*") do if exist "%%d\bin\psql.exe" set "PSQL=%%d\bin\psql.exe"
)
if not defined PSQL (
  echo [ERROR] psql.exe not found. Please install PostgreSQL, or add its bin folder to PATH.
  pause & exit /b 1
)
echo Using psql: "%PSQL%"
echo Server    : %PGHOST%:%PGPORT%   user: %PGUSER%
echo Database  : %DBNAME%   (will be DROPPED and re-created)
echo.
set /p OK=Continue? (Y/N): 
if /i not "%OK%"=="Y" exit /b 0
set /p PGPASSWORD=Password for %PGUSER%: 
echo.

echo [1/5] Testing login ...
"%PSQL%" -d postgres -v ON_ERROR_STOP=1 -q -t -c "SELECT 1" >nul 2>&1 || (
  echo [ERROR] Cannot log in. Wrong password, or PostgreSQL service is not running.
  pause & exit /b 1
)

echo [2/5] Re-creating database %DBNAME% (closing open connections first) ...
"%PSQL%" -d postgres -v ON_ERROR_STOP=1 -q -t -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '%DBNAME%' AND pid <> pg_backend_pid()" >nul || goto fail
"%PSQL%" -d postgres -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS %DBNAME%" || goto fail
"%PSQL%" -d postgres -v ON_ERROR_STOP=1 -q -c "CREATE DATABASE %DBNAME% ENCODING 'UTF8' TEMPLATE template0" || goto fail

echo [3/5] Creating 6 tables (schema.sql) ...
"%PSQL%" -d %DBNAME% -v ON_ERROR_STOP=1 -q -f schema.sql || goto fail

echo [4/5] Importing data (import.sql), this takes about 10-30 seconds ...
"%PSQL%" -d %DBNAME% -v ON_ERROR_STOP=1 -q -f import.sql >nul || goto fail

echo [5/5] Checking row counts ...
"%PSQL%" -d %DBNAME% -P pager=off -c "SELECT t.table_name, t.rows, t.expected, CASE WHEN t.rows = t.expected THEN 'OK' ELSE 'MISMATCH' END AS status FROM (SELECT 'molecules' AS table_name, (SELECT count(*) FROM molecules) AS rows, 56643 AS expected UNION ALL SELECT 'peptide_records', (SELECT count(*) FROM peptide_records), 57472 UNION ALL SELECT 'bioactivities', (SELECT count(*) FROM bioactivities), 85457 UNION ALL SELECT 'source_texts', (SELECT count(*) FROM source_texts), 21573 UNION ALL SELECT 'publications', (SELECT count(*) FROM publications), 6178 UNION ALL SELECT 'record_publications', (SELECT count(*) FROM record_publications), 32270) t"
echo.
echo Done!
echo In pgAdmin: right-click "Databases" ^> Refresh, then open "%DBNAME%".
echo Example queries: open "查詢指令.sql" in pgAdmin Query Tool.
pause
exit /b 0

:fail
echo.
echo [ERROR] Import failed. See the message above.
echo  - "is being accessed by other users": close pgAdmin's Query Tool on %DBNAME% and run again
echo  - "permission denied" for a .csv: move this folder to e.g. C:\adam2 and run again
pause
exit /b 1
