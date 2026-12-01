#!/usr/bin/env python3
"""Save a GitHub credential to a local Holm app without echo, argv or disk exposure."""
import argparse
import getpass
import re
import shutil
import subprocess
import sys
import warnings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('name', choices=['CLIENT_SECRET', 'BOT_TOKEN'])
    parser.add_argument('--app', required=True, help='Exact local Holm app ID')
    args = parser.parse_args()
    if not re.fullmatch(r'holm_app_[A-Za-z0-9]+', args.app):
        parser.error('Provide the exact Holm app ID, not a hostname or URL.')
    if not sys.stdin.isatty():
        parser.error('Run this in your own interactive Terminal; hidden input requires a TTY.')
    executable = shutil.which('holm')
    if not executable:
        parser.error('holm is not on PATH. Add its installation directory to PATH first.')
    print('Paste only the GitHub credential at the hidden prompt. Nothing will appear as you type.')
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', getpass.GetPassWarning)
            value = getpass.getpass(args.name + ': ')
    except (EOFError, KeyboardInterrupt, getpass.GetPassWarning):
        raise SystemExit('Cancelled, or hidden input is unavailable. No credential was saved.')
    if not re.fullmatch(r'[A-Za-z0-9_.~-]{32,4096}', value):
        parser.error('Expected a single credential value, at least 32 characters, without whitespace. Do not paste its label, a URL or the Client ID.')
    command = [executable, '@local', 'secret', 'runtime', 'set', args.name,
               '--stdin', '--app', args.app]
    try:
        result = subprocess.run(command, input=value, text=True, capture_output=True,
                                timeout=30, check=False)
    except (OSError, subprocess.TimeoutExpired):
        raise SystemExit('Could not complete the local secret update. No credential was printed. Check the local node before retrying.')
    finally:
        value = None
    # Print only our own fixed metadata messages, never arbitrary command output.
    if result.returncode != 0:
        raise SystemExit('Holm refused the update. No credential was printed. Check the local app ID, node access and CLI version.')
    print('Saved ' + args.name + ' to ' + args.app + ' on @local.')
    print('The credential was not put in command arguments or a project file. Clear your clipboard if you copied it.')


if __name__ == '__main__':
    main()
