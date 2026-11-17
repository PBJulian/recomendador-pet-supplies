#!/usr/bin/env bash
# Ejecuta los notebooks en orden y guarda sus resultados en el mismo archivo.
# Uso: bash scripts/ejecutar_notebooks.sh            (01 a 06)
#      bash scripts/ejecutar_notebooks.sh 05 06       (sólo esos)
set -euo pipefail
cd "$(dirname "$0")/../notebooks"
PY="../.venv/bin/python"
# Registra (o actualiza) el kernel del entorno virtual para no usar el Python del sistema.
"$PY" -m ipykernel install --user --name proyecto_bigdata --display-name "Python (Proyecto BigData)" >/dev/null
seleccion=("${@:-01 02 03 04 05 06}")
for prefijo in ${seleccion[@]}; do
  for nb in ${prefijo}_*.ipynb; do
    echo ">> Ejecutando $nb"
    "$PY" -m jupyter nbconvert --to notebook --execute --inplace \
      --ExecutePreprocessor.kernel_name=proyecto_bigdata --ExecutePreprocessor.timeout=3600 "$nb"
  done
done
