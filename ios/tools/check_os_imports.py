#!/usr/bin/env python3
"""Check that a built iOS app can bind every symbol it strongly imports from the OS
on an older OS runtime.

For each Mach-O in the app bundle (main executable, Lokips.debug.dylib, embedded
dylibs), list its imports with `dyld_info -imports`. Every import that is not weak
(neither the symbol nor its whole dylib is weak-linked) and that comes from an OS
library must be exported by that library in the given runtime root, directly or through
a re-export. A missing one is exactly the "dyld: Symbol not found" abort at launch,
before any app code runs.

Usage:
  check_os_imports.py <App.app> [RuntimeRoot] [--arch arm64] [--scope swift|all]

RuntimeRoot is a simulator runtime's RuntimeRoot, for example
  ".../iOS 26.4.simruntime/Contents/Resources/RuntimeRoot"
When omitted, the oldest installed iOS simulator runtime is used (from
`xcrun simctl list runtimes`), and it must be older than the SDK the app was built
with (otherwise it proves nothing: exit 2). Install one from Xcode > Settings >
Components if none is found.

Coverage: this proves the app binds on the runtime checked, i.e. catches symbols
newer than that runtime. It says nothing about iOS versions between the app's
MinimumOSVersion and that runtime; those are printed as UNVERIFIED. (Xcode 27
offers no simulator older than iOS 26, so iOS 17-25 can't be checked this way.)

Keep an iOS 26.x simulator runtime installed. From iOS 27 the simulator runtimes
keep the Swift libraries only inside their dyld shared cache, which dyld_info
can't read, so they are skipped here and can never be the runtime checked.

Why this exists: swift-collections 1.7.0 built with Xcode 27 strongly imported
_swift_initBorrow, which only the iOS 27 Swift runtime exports, so the app died
in dyld on every iPhone below iOS 27. Nothing in the build flagged it.

--scope swift (default) checks only /usr/lib/swift/*.dylib, which is where the
compiler's own runtime entry points live (swift_initBorrow and friends). Those files
are complete in a simulator runtime. --scope all also checks frameworks and /usr/lib;
a few of those re-export libraries the simulator loads from the host macOS (for
example libSystem -> libsystem_platform), and a symbol that could live in such a
library is reported as UNVERIFIED rather than MISSING.

Exit 0: every checked strong import resolves. Exit 1: at least one is missing.
Exit 2: the check could not run (never treat that as a pass).
"""
import argparse
import glob
import json
import os
import plistlib
import re
import subprocess
import sys

MACHO_MAGICS = (b"\xcf\xfa\xed\xfe", b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca")
IMPORT_RE = re.compile(r"^\s+0x[0-9A-Fa-f]+\s+(\S+)(\s+\[weak-import\])?\s+\(from (.+?)\)\s*$")
EXPORT_RE = re.compile(r"^\s+(?:0x[0-9A-Fa-f]+|\[re-export\])\s+(\S+)")
REEXPORT_RE = re.compile(r"cmd LC_REEXPORT_DYLIB\s+cmdsize \d+\s+name (\S+)")
RPATH_RE = re.compile(r"cmd LC_RPATH\s+cmdsize \d+\s+path (\S+)")


def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError("%s failed: %s" % (" ".join(cmd), p.stderr.strip()[:500]))
    return p.stdout


def macho_files(app):
    out = []
    for root, dirs, files in os.walk(app):
        # Test bundles are injected into Debug builds and never ship; XCTest is
        # provided by the test runner, not embedded.
        dirs[:] = [d for d in dirs if not d.endswith(".xctest")]
        for f in files:
            path = os.path.join(root, f)
            if os.path.islink(path):
                continue
            try:
                with open(path, "rb") as fh:
                    if fh.read(4) in MACHO_MAGICS:
                        out.append(path)
            except OSError:
                pass
    return sorted(out)


def imports_of(path, arch):
    """Return ({leaf: (install_name, attrs)}, [(symbol, weak, leaf)])."""
    text = run(["xcrun", "dyld_info", "-arch", arch, "-linked_dylibs", "-imports", path])
    linked, imports, section = {}, [], None
    for line in text.splitlines():
        s = line.strip()
        if s.startswith("-"):
            section = {"-linked_dylibs:": "linked", "-imports:": "imports"}.get(s)
            continue
        if section == "linked":
            parts = s.split()  # "weak-link   /usr/lib/swift/libswiftCoreAudio.dylib"
            if not parts or not parts[-1].startswith(("/", "@")):
                continue
            install, attrs = parts[-1], set(parts[:-1])
            leaf = os.path.basename(install)
            if leaf.endswith(".dylib"):
                leaf = leaf[: -len(".dylib")]
            linked[leaf] = (install, attrs)
            linked.setdefault(leaf.split(".")[0], (install, attrs))  # libobjc.A -> libobjc
        elif section == "imports":
            m = IMPORT_RE.match(line)
            if m:
                imports.append((m.group(1), bool(m.group(2)), m.group(3)))
    return linked, imports


_cache = {}


def exports_of(root, install, arch, stack=()):
    """(symbols, complete) for a runtime library, following LC_REEXPORT_DYLIB.
    complete is False when some library in the re-export chain is not on disk.
    Returns (None, False) when the library itself is not on disk."""
    if install in _cache:
        return _cache[install]
    if install in stack:
        return set(), True
    path = os.path.join(root, install.lstrip("/"))
    if not os.path.exists(path):
        _cache[install] = (None, False)
        return _cache[install]
    syms, complete = set(), True
    for line in run(["xcrun", "dyld_info", "-arch", arch, "-exports", path]).splitlines():
        m = EXPORT_RE.match(line)
        if m and m.group(1) != "symbol":
            syms.add(m.group(1))
    for sub in REEXPORT_RE.findall(run(["otool", "-arch", arch, "-l", path])):
        s2, c2 = exports_of(root, sub, arch, stack + (install,))
        if s2 is None:
            complete = False
        else:
            syms |= s2
            complete = complete and c2
    _cache[install] = (syms, complete)
    return _cache[install]


RUNTIME_GLOBS = (
    "/Library/Developer/CoreSimulator/Volumes/*/Library/Developer/CoreSimulator/"
    "Profiles/Runtimes/iOS *.simruntime/Contents/Resources/RuntimeRoot",
    "/Library/Developer/CoreSimulator/Profiles/Runtimes/iOS *.simruntime/"
    "Contents/Resources/RuntimeRoot",
)


def version_tuple(text):
    return tuple(int(p) for p in re.findall(r"\d+", text)[:3])


def installed_runtimes():
    """[(version tuple, RuntimeRoot)] for every available iOS simulator runtime.
    simctl sees cryptex-mounted runtimes too; the globs are only a fallback."""
    roots = []
    try:
        data = json.loads(run(["xcrun", "simctl", "list", "runtimes", "-j"]))
        for r in data.get("runtimes", []):
            root = r.get("runtimeRoot") or ""
            if r.get("platform") == "iOS" and r.get("isAvailable") and os.path.isdir(root):
                roots.append((version_tuple(r.get("version", "")), root))
    except (RuntimeError, ValueError):
        pass
    if roots:
        return roots
    for pattern in RUNTIME_GLOBS:
        for root in glob.glob(pattern):
            m = re.search(r"iOS ([\d.]+)\.simruntime", root)
            if m:
                roots.append((version_tuple(m.group(1)), root))
    return roots


def oldest_runtime_root():
    """The oldest installed iOS simulator RuntimeRoot, if it predates the SDK."""
    roots = [(v, r) for v, r in installed_runtimes()
             if os.path.exists(os.path.join(r, "usr/lib/swift/libswiftCore.dylib"))]
    if not roots:
        print("error: no usable iOS simulator runtime (iOS 26.x or older, with its Swift "
              "libraries on disk) is installed; add one in Xcode > Settings > Components",
              file=sys.stderr)
        return None
    version, root = min(roots)
    sdk = version_tuple(run(["xcrun", "--sdk", "iphoneos", "--show-sdk-version"]))
    if version[:1] >= sdk[:1]:
        print("error: the oldest installed runtime (iOS %s) is not older than the "
              "iOS %s SDK, so it cannot catch symbols new in this SDK; install an older "
              "runtime from Xcode > Settings > Components"
              % (".".join(map(str, version)), ".".join(map(str, sdk))), file=sys.stderr)
        return None
    return root


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("app")
    ap.add_argument("runtime_root", nargs="?")
    ap.add_argument("--arch", default="arm64")
    ap.add_argument("--scope", choices=("swift", "all"), default="swift")
    a = ap.parse_args()
    if a.runtime_root is None:
        try:
            a.runtime_root = oldest_runtime_root()
        except RuntimeError as e:
            print("error: %s" % e, file=sys.stderr)
            return 2
        if a.runtime_root is None:
            return 2
    core = os.path.join(a.runtime_root, "usr/lib/swift/libswiftCore.dylib")
    if not os.path.isdir(a.app) or not os.path.exists(core):
        print("error: need an .app bundle and a runtime root containing %s" % core,
              file=sys.stderr)
        return 2

    missing, unverified, checked = set(), set(), 0
    try:
        binaries = macho_files(a.app)
        if not binaries:
            print("error: no Mach-O files in %s" % a.app, file=sys.stderr)
            return 2
        for binary in binaries:
            rel = os.path.relpath(binary, a.app)
            linked, imports = imports_of(binary, a.arch)
            os_rpaths = [r for r in RPATH_RE.findall(run(["otool", "-arch", a.arch, "-l", binary]))
                         if r.startswith(("/usr/lib/", "/System/"))]
            for leaf, (install, attrs) in linked.items():
                if install.startswith("@rpath/") and "weak-link" not in attrs:
                    name = install[len("@rpath/"):]
                    embedded = any(os.path.exists(os.path.join(a.app, d, name))
                                   for d in ("Frameworks", ""))
                    # A Debug build for a specific run destination can leave a
                    # back-deployment library to the OS via LC_RPATH /usr/lib/swift;
                    # that only holds on runtimes that ship it, so resolve it
                    # against the runtime being checked.
                    from_os = any(os.path.exists(os.path.join(a.runtime_root, r.lstrip("/"), name))
                                  for r in os_rpaths)
                    if not embedded and not from_os:
                        missing.add("%s: links %s but neither the bundle nor this runtime has it"
                                    % (rel, install))
            for sym, weak, leaf in imports:
                if weak or leaf.startswith("<"):  # weak import, or weak-def coalescing
                    continue
                install, attrs = linked.get(leaf, (None, set()))
                if install is None:
                    unverified.add("%s: %s from unknown library %s" % (rel, sym, leaf))
                    continue
                if "weak-link" in attrs or install.startswith("@"):
                    continue
                if a.scope == "swift" and not install.startswith("/usr/lib/swift/"):
                    continue
                if not install.startswith(("/usr/lib/", "/System/Library/")):
                    continue
                syms, complete = exports_of(a.runtime_root, install, a.arch)
                checked += 1
                if syms is None:
                    missing.add("%s: needs %s, absent from this runtime" % (rel, install))
                elif sym not in syms:
                    (missing if complete else unverified).add(
                        "%s: %s (strong) not exported by %s" % (rel, sym, install))
    except RuntimeError as e:
        print("error: %s" % e, file=sys.stderr)
        return 2

    runtime_version = version_tuple(re.search(r"iOS ([\d.]+)\.simruntime", a.runtime_root).group(1)) \
        if re.search(r"iOS ([\d.]+)\.simruntime", a.runtime_root) else None
    try:
        with open(os.path.join(a.app, "Info.plist"), "rb") as fh:
            min_os = version_tuple(plistlib.load(fh).get("MinimumOSVersion", ""))
    except (OSError, ValueError):
        min_os = ()
    if runtime_version and min_os and min_os < runtime_version:
        print("UNVERIFIED iOS %s up to (not including) iOS %s: the app supports them but "
              "no runtime that old is installed, so strong imports new in those releases "
              "are not checked" % (".".join(map(str, min_os)), ".".join(map(str, runtime_version))))

    for u in sorted(unverified):
        print("UNVERIFIED " + u)
    for m in sorted(missing):
        print("MISSING " + m)
    print("%s: %d strong imports (%s, scope=%s) checked against %s" % (
        "FAIL" if missing else "OK", checked, a.arch, a.scope, a.runtime_root))
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
