#!/usr/bin/env bash
set -euo pipefail

#
# Jekyll management script for aspectran.github.io
#
# USAGE:
#   ./jekyll.sh [command] [options]
#
# COMMANDS:
#   setup             Install Ruby/Bundler dependencies (Ubuntu/WSL) and gems
#   install           Alias for 'setup'
#   serve             Start local Jekyll dev server with LiveReload (default)
#   build             Build production site into _site
#   build-dev         Build development site into _site
#   clean             Clean generated _site and Jekyll cache
#   update            Update Bundler gems
#   help              Show this help message
#

cd "$(cd "$(dirname "$0")" && pwd)"

# Strip Windows PATH entries on WSL so native Linux Ruby/Bundler are always used
if grep -qi microsoft /proc/version 2>/dev/null; then
  clean_path=""
  IFS=':' read -ra path_entries <<< "$PATH"
  for entry in "${path_entries[@]}"; do
    case "$entry" in
      /mnt/[a-zA-Z]/*|/mnt/[a-zA-Z]) continue ;;
    esac
    clean_path="${clean_path:+${clean_path}:}${entry}"
  done
  export PATH="$clean_path"
fi

function die() {
  echo "$1" >&2
  exit 1
}

function usage() {
  awk 'NR <= 2 {next} /^#/ {sub(/^# ?/, ""); print; next} !/^$/ {exit}' "$0"
  exit 2
}

BUNDLE_BIN=""

function resolve_bundle_bin() {
  if command -v bundle >/dev/null 2>&1; then
    BUNDLE_BIN="$(command -v bundle)"
  elif command -v bundle3.2 >/dev/null 2>&1; then
    BUNDLE_BIN="$(command -v bundle3.2)"
  elif command -v bundler3.2 >/dev/null 2>&1; then
    BUNDLE_BIN="$(command -v bundler3.2)"
  else
    BUNDLE_BIN=""
  fi
}

function run_bundle() {
  "$BUNDLE_BIN" "$@"
}

function ensure_ruby_env() {
  resolve_bundle_bin
  if ! command -v ruby >/dev/null 2>&1 || [ -z "$BUNDLE_BIN" ]; then
    die "Ruby or Bundler is not installed. Run './jekyll.sh setup' first."
  fi
}

function prepare_lockfile() {
  if [ -f "Gemfile.lock" ] && ! awk '/^PLATFORMS$/{f=1;next} f && /^$/{exit} f{print}' Gemfile.lock | grep -q "linux"; then
    echo "Removing non-Linux Gemfile.lock before installing gems..."
    rm -f Gemfile.lock
  fi
}

function ensure_bundle() {
  ensure_ruby_env
  prepare_lockfile
  run_bundle config set --local path 'vendor/bundle' >/dev/null
  if ! run_bundle check >/dev/null 2>&1; then
    echo "Installing Ruby gems into vendor/bundle..."
    run_bundle install
  fi
}

function command_setup() {
  resolve_bundle_bin
  local needs_apt=false
  if ! command -v ruby >/dev/null 2>&1 || [ -z "$BUNDLE_BIN" ] || ! command -v gcc >/dev/null 2>&1 || ! command -v make >/dev/null 2>&1; then
    needs_apt=true
  elif command -v dpkg >/dev/null 2>&1; then
    for pkg in zlib1g-dev libffi-dev libssl-dev libyaml-dev; do
      if ! dpkg -s "$pkg" >/dev/null 2>&1; then
        needs_apt=true
        break
      fi
    done
  fi

  if [ "$needs_apt" = true ]; then
    if command -v apt-get >/dev/null 2>&1; then
      echo "Installing Ruby and build dependencies via apt..."
      sudo apt-get update
      sudo apt-get install -y ruby-full bundler build-essential zlib1g-dev libffi-dev libssl-dev libyaml-dev
    else
      die "Please install Ruby, Bundler, gcc, make, zlib, libffi, openssl, and libyaml development headers."
    fi
  fi

  ensure_ruby_env
  prepare_lockfile
  run_bundle config set --local path 'vendor/bundle'
  run_bundle install "$@"
}

function command_serve() {
  ensure_bundle
  exec "$BUNDLE_BIN" exec jekyll serve --config _config.yml,_config-dev.yml --livereload --incremental "$@"
}

function command_build() {
  ensure_bundle
  run_bundle exec jekyll build "$@"
}

function command_build_dev() {
  ensure_bundle
  run_bundle exec jekyll build --config _config.yml,_config-dev.yml "$@"
}

function command_clean() {
  ensure_bundle
  run_bundle exec jekyll clean "$@"
}

function command_update() {
  ensure_ruby_env
  run_bundle config set --local path 'vendor/bundle'
  run_bundle update "$@"
}

function main() {
  local command="${1:-serve}"
  if [ "$#" -gt 0 ]; then
    shift
  fi

  case "$command" in
    setup|install)
      command_setup "$@"
      ;;
    serve)
      command_serve "$@"
      ;;
    build)
      command_build "$@"
      ;;
    build-dev)
      command_build_dev "$@"
      ;;
    clean)
      command_clean "$@"
      ;;
    update)
      command_update "$@"
      ;;
    help|-h|--help)
      usage
      ;;
    *)
      echo "Unknown command: $command" >&2
      usage
      ;;
  esac
}

main "$@"
