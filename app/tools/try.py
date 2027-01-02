#!/usr/bin/env python3
"""Looks for crashes on a pretend Android phone (the "try" job in .github/workflows/app.yml).

  try.py patch   makes the app behave as on a slow phone with a real account: every page comes a moment later, and the 3D
                 athlete takes all its steps down soon. Only ever in a checkout that's thrown away.
  try.py drive   walks through the installed app on the sample day, and says after which step it was gone.
"""
import re, subprocess, sys, time
import xml.etree.ElementTree as ET

APP = "cc.wattsnext.app"


def patch():
    def edit(path, old, new):
        text = open(path).read()
        assert old in text, (path, old)
        open(path, "w").write(text.replace(old, new, 1))
    edit("lib/plan.ts", "useState<T | NoToday | null>(first)", "useState<T | NoToday | null>(isSample ? null : first)")
    edit("lib/plan.ts", "  // Only the newest question counts.", "  const later = useRef(first).current;\n  useEffect(() => { if (isSample) setTimeout(() => setData(later()), 1200); }, []);\n  // Only the newest question counts.")
    text = open("figure/Athlete.tsx").read()
    now = text.replace("LIGHT_START ? 24", "LIGHT_START ? 3", 1)
    assert now != text
    open("figure/Athlete.tsx", "w").write(now)


def adb(*a, out=False):
    r = subprocess.run(["adb", *a], capture_output=True, text=not out)
    return r.stdout


def alive():
    return adb("shell", "pidof", APP).strip()


def nodes():
    adb("shell", "uiautomator", "dump", "/sdcard/u.xml")
    try:
        return list(ET.fromstring(adb("shell", "cat", "/sdcard/u.xml")).iter("node"))
    except ET.ParseError:
        return []


def tap(name):
    for n in nodes():
        if name in (n.get("text"), n.get("content-desc")) or (n.get("content-desc") or "").startswith(name + ","):
            x0, y0, x1, y1 = map(int, re.findall(r"\d+", n.get("bounds")))
            adb("shell", "input", "tap", str((x0 + x1) // 2), str((y0 + y1) // 2))
            return True
    return False


def drive():
    bad, n = [], 0

    def after(what, wait=3.0):
        nonlocal n
        time.sleep(wait)
        n += 1
        pid = alive()
        print(f"{'ok  ' if pid else 'GONE'} {what}", flush=True)
        with open(f"out/try-{n:02d}.png", "wb") as f:
            f.write(adb("exec-out", "screencap", "-p", out=True))
        if not pid:
            bad.append(what)
            print(adb("logcat", "-b", "crash", "-d")[-4000:], flush=True)
            adb("logcat", "-b", "crash", "-c")
            adb("shell", f"am start -W -a android.intent.action.VIEW -d 'wattsnext://sample?to=library' {APP}")
            time.sleep(5)

    def show(to, wait=5.0):
        adb("shell", f"am start -W -a android.intent.action.VIEW -d 'wattsnext://{to}' {APP}")
        after(to, wait)

    def press(name, wait=3.0):
        hit = tap(name)
        after(f"tap {name}{'' if hit else ' (not there)'}", wait)

    def swipe(times=3):
        for _ in range(times):
            adb("shell", "input", "swipe", "540", "1900", "540", "500", "150")
        after("scrolled down")
        for _ in range(3 * times):
            adb("shell", "input", "swipe", "540", "700", "540", "2000", "150")
        after("scrolled up")

    adb("logcat", "-b", "crash", "-c")
    show("sample?moment=morning", 12)
    press("More")
    press("Workouts", 5)
    swipe()
    for name in ("Running", "Strength"):
        press(name)
        swipe()
    press("Exercises")
    swipe()
    press("Grid")
    press("Small grid")
    press("List")
    press("Mobility")
    press("Moves")
    press("Cycling")
    show("sample?tabs=/workouts,/,/learn,/coach")
    press("Workouts", 5)
    swipe()
    show("sample?to=library")
    for page in ("settings", "readiness", "progress", "profile"):
        show(f"sample?to={page}")
        swipe()
    show("sample?to=session/s-heavy-30", 60)
    show("exercise/goblet?look=glow", 40)
    show("exercise/plank", 40)
    # He stays ready between pages: these should take a moment ("ready after" below).
    show("exercise/pullup?look=athlete", 12)
    adb("shell", "input", "keyevent", "4")
    after("went back", 8)
    show("sample?to=session/s-heavy-30", 25)
    show("sample?to=library", 6)
    swipe()
    print("\n".join(["", f"{len(bad)} crashes", *bad]))
    print(adb("logcat", "-d", "-v", "brief", "ReactNativeJS:V", "AndroidRuntime:E", "libc:F", "DEBUG:F", "*:S")[-6000:])
    sys.exit(bool(bad))


{"patch": patch, "drive": drive}[sys.argv[1]]()
