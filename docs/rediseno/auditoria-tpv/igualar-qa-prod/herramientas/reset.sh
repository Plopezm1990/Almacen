#!/bin/bash
# Recrea la base local indicada ($1) desde cero.
psql -h /tmp -p 54329 -U postgres -d template1 -q -c "drop database if exists $1 with (force)" -c "create database $1"
