"""Start the colour check on this computer."""

import argparse

from proof.server import serve


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8904)
    parser.add_argument("--database", default=".runtime/reviews.sqlite")
    args = parser.parse_args()
    serve(args.port, args.database)


if __name__ == "__main__":
    main()
