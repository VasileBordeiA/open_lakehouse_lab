# Maintainer shortcuts. Learners only need `docker compose up -d --build`.
COMPOSE := docker compose -f docker-compose.yml -f docker-compose.dev.yml

.PHONY: up down reset check-ports test-stack test shell notebooks solutions

up:
	$(COMPOSE) up -d --build --wait

down:
	$(COMPOSE) down

reset:
	$(COMPOSE) down -v

# Host-side: a port set in the environment (or .env) must reach the published mapping.
# `compose config` prints ports in long form; awk folds them back to host_ip:published.
check-ports:
	@TRINO_PORT=18080 docker compose config \
		| awk '/- mode:/ {ip = ""} /host_ip:/ {ip = $$2} /published:/ {gsub(/"/, "", $$2); print ip ":" $$2}' \
		| grep -qx '127.0.0.1:18080' \
		|| { echo "FAIL: TRINO_PORT=18080 did not produce a 127.0.0.1:18080 mapping"; exit 1; }
	@echo "OK: host ports are overridable"

test-stack: check-ports
	$(COMPOSE) exec -T jupyter pytest /lab/tests/test_stack.py

test:
	$(COMPOSE) exec -T jupyter pytest /lab/tests

shell:
	$(COMPOSE) exec jupyter bash

# Rebuild learner (notebooks/) and solution (solutions/) notebooks from notebooks_src/.
notebooks:
	$(COMPOSE) exec -T jupyter python /lab/scripts/build_notebooks.py

# Reset the lab with 99, then execute solutions/00-04 in order and save their outputs
# (the lab ends as a learner leaves it after 04). Run `make notebooks` first if the
# sources changed: it rewrites solutions/ without outputs.
solutions:
	$(COMPOSE) exec -T jupyter python /lab/scripts/run_solutions.py
