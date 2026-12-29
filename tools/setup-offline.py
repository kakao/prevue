import sys

from dev_client import checkout, emit

if __name__ == "__main__":
    sys.exit(emit(checkout("setup", {"offline": True})))
