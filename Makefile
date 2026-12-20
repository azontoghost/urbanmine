PYTHON ?= python
RSCRIPT ?= Rscript
STATA ?= StataMP-64

.PHONY: all ingest python r stata export test build clean

all: ingest python r stata export

ingest:
	$(PYTHON) pipeline/python/00_ingest_public_data.py

python:
	$(PYTHON) pipeline/python/01_weibull_urban_mining.py
	$(PYTHON) pipeline/python/02_trade_leakage_gnn.py
	$(PYTHON) pipeline/python/03_mrio_valorization.py

r:
	$(RSCRIPT) pipeline/r/01_bym2_informal_imputation.R
	$(RSCRIPT) pipeline/r/02_sda_lca_pareto.R

stata:
	$(STATA) /e do pipeline/stata/01_csdid_epr_policy.do
	$(STATA) /e do pipeline/stata/02_spatial_durbin_sfpanel.do

export:
	$(PYTHON) pipeline/python/05_export_workbench_bundle.py

test:
	pytest -v tests/test_pipeline.py

build:
	npm run lint
	npm run build

clean:
	rm -rf data/staging/*.parquet data/staging/*.csv data/processed/*.parquet data/processed/*.csv data/processed/*.dta data/processed/stata/*.csv output/figures/*.png
