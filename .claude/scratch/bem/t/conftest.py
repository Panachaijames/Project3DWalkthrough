"""Scratch conftest for the delta check: loads the API suite's conftest (fixtures client, data_copy, seeded, ...) from
the project read-only. sys.path gets the project's tests folder (kit, test_be_max_send, ...)."""
import importlib.util
import os
import sys

TESTS = r'C:/Users/DWP2/Desktop/Project walkthrough/app/services/api/tests'
if TESTS not in sys.path:
    sys.path.insert(0, TESTS)

_spec = importlib.util.spec_from_file_location('api_suite_conftest', os.path.join(TESTS, 'conftest.py'))
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)
globals().update({k: v for k, v in vars(_mod).items() if not k.startswith('__')})
