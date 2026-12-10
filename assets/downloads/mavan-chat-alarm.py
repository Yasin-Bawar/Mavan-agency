"""Mavan chat alarm for Windows.

Rings a loud alarm and pops up a window the moment someone writes in the live chat on
mavan.app, so you can answer fast. It runs quietly in the background, starts by itself
when you log in to Windows, and comes back by itself if it ever stops.

Setup (once):
  1. Install Python from https://www.python.org/downloads/ (tick "Add python.exe to PATH").
  2. Double-click this file, or run:   python mavan-chat-alarm.py --install
  3. Paste the alarm key from mavan.app > admin > Chat.

Other commands:
  python mavan-chat-alarm.py --test        play the alarm and show the pop-up once
  python mavan-chat-alarm.py --status      check the connection and show waiting chats
  python mavan-chat-alarm.py --uninstall   stop it starting with Windows
  python mavan-chat-alarm.py --key         change the alarm key

Uses only Python's standard library. Settings and a log file are kept in
%APPDATA%\\MavanChatAlarm. The key only lets this app see that a chat is waiting
(name, topic and the first line of the message), nothing else.
"""

import argparse
import json
import logging
import logging.handlers
import math
import os
import queue
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import wave
import webbrowser

APP = "Mavan Chat Alarm"
VERSION = "1.0"
SITE = "https://www.mavan.app"
ADMIN_CHAT = SITE + "/partners/admin/#chat"
POLL_SECONDS = 5
SNOOZE_SECONDS = 5 * 60
REMIND_SECONDS = 3 * 60  # ring again if a chat is still waiting and nobody reacted
IS_WINDOWS = os.name == "nt"

if IS_WINDOWS:
    HOME = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), "MavanChatAlarm")
else:
    HOME = os.path.join(os.path.expanduser("~"), ".mavan-chat-alarm")
CONFIG_FILE = os.path.join(HOME, "config.json")
LOG_FILE = os.path.join(HOME, "alarm.log")
SOUND_FILE = os.path.join(HOME, "alarm.wav")
STARTUP_FILE = os.path.join(
    os.environ.get("APPDATA", ""), "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "Mavan Chat Alarm.cmd"
)

log = logging.getLogger("mavan")


# ---------------------------------------------------------------- setup helpers
def setup_logging(console=False):
    os.makedirs(HOME, exist_ok=True)
    log.setLevel(logging.INFO)
    if not log.handlers:
        fh = logging.handlers.RotatingFileHandler(LOG_FILE, maxBytes=1_000_000, backupCount=2, encoding="utf-8")
        fh.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
        log.addHandler(fh)
        if console and sys.stdout:
            sh = logging.StreamHandler(sys.stdout)
            sh.setFormatter(logging.Formatter("%(message)s"))
            log.addHandler(sh)


def load_config():
    try:
        with open(CONFIG_FILE, encoding="utf-8") as f:
            cfg = json.load(f)
        return cfg if isinstance(cfg, dict) else {}
    except (OSError, ValueError):
        return {}


def save_config(cfg):
    os.makedirs(HOME, exist_ok=True)
    tmp = CONFIG_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)
    os.replace(tmp, CONFIG_FILE)


# ---------------------------------------------------------------- talking to mavan.app
class Api:
    def __init__(self, site, key):
        self.site = site.rstrip("/")
        self.key = key
        self.url = None
        self.anon = None
        self.fetched = 0

    def _request(self, url, data=None, headers=None, timeout=15):
        h = {"User-Agent": "MavanChatAlarm/" + VERSION, "Accept": "application/json"}
        h.update(headers or {})
        body = None
        if data is not None:
            body = json.dumps(data).encode("utf-8")
            h["Content-Type"] = "application/json"
        req = urllib.request.Request(url, data=body, headers=h, method="POST" if body is not None else "GET")
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return json.loads(res.read().decode("utf-8") or "null")

    def settings(self, force=False):
        # The database address and its public key come from the website, refreshed every hour
        if force or not self.url or time.time() - self.fetched > 3600:
            cfg = self._request(self.site + "/api/config")
            if not cfg or not cfg.get("configured"):
                raise RuntimeError("The website's chat isn't set up yet (Supabase settings missing).")
            self.url, self.anon, self.fetched = cfg["url"].rstrip("/"), cfg["anonKey"], time.time()
        return self.url, self.anon

    def status(self):
        url, anon = self.settings()
        headers = {"apikey": anon}
        if anon.startswith("eyJ"):
            headers["Authorization"] = "Bearer " + anon
        try:
            return self._request(url + "/rest/v1/rpc/chat_alarm_status", {"p_secret": self.key}, headers)
        except urllib.error.HTTPError as e:
            text = e.read().decode("utf-8", "replace")
            if "Not allowed" in text:
                raise PermissionError("The alarm key is wrong. Copy it again from mavan.app > admin > Chat.")
            if e.code == 404:
                self.settings(force=True)
                raise RuntimeError("Chat isn't switched on in the database yet. Run the latest creators.sql in Supabase.")
            raise RuntimeError("The database answered %s: %s" % (e.code, text[:200]))


# ---------------------------------------------------------------- the sound
def make_sound():
    """A loud two-tone siren, about 1.6 seconds, written once next to the settings."""
    if os.path.exists(SOUND_FILE):
        return SOUND_FILE
    os.makedirs(HOME, exist_ok=True)
    rate = 22050
    frames = bytearray()
    for tone, length in [(880, 0.2), (0, 0.05), (1320, 0.2), (0, 0.05)] * 3 + [(0, 0.4)]:
        for i in range(int(rate * length)):
            v = 0 if tone == 0 else int(30000 * math.sin(2 * math.pi * tone * i / rate))
            frames += struct.pack("<h", v)
    with wave.open(SOUND_FILE, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(bytes(frames))
    return SOUND_FILE


class Siren:
    def __init__(self):
        self.on = False

    def start(self):
        if self.on:
            return
        self.on = True
        if IS_WINDOWS:
            import winsound

            try:
                winsound.PlaySound(make_sound(), winsound.SND_FILENAME | winsound.SND_ASYNC | winsound.SND_LOOP)
            except RuntimeError:
                winsound.MessageBeep(winsound.MB_ICONEXCLAMATION)
        else:
            sys.stdout.write("\a")
            sys.stdout.flush()

    def stop(self):
        if not self.on:
            return
        self.on = False
        if IS_WINDOWS:
            import winsound

            winsound.PlaySound(None, winsound.SND_PURGE)


# ---------------------------------------------------------------- the pop-up
TOPICS = {"websites": "Websites & software", "brand": "Brand", "creator": "Creator", "other": "Other"}


class Popup:
    """An always-on-top window. tkinter has to run on the main thread, so the checker
    thread sends it messages through a queue."""

    def __init__(self, on_open, on_snooze):
        import tkinter as tk

        self.tk = tk
        self.on_open = on_open
        self.on_snooze = on_snooze
        self.root = tk.Tk()
        self.root.withdraw()
        self.win = None
        self.chat_id = None
        self.inbox = queue.Queue()
        self.root.after(300, self._pump)

    def _pump(self):
        try:
            while True:
                kind, data = self.inbox.get_nowait()
                if kind == "show":
                    self._show(data)
                elif kind == "hide":
                    self._hide()
        except queue.Empty:
            pass
        self.root.after(300, self._pump)

    def _show(self, latest):
        tk = self.tk
        self._hide()
        self.chat_id = (latest or {}).get("id")
        name = (latest or {}).get("name") or "Someone"
        topic = TOPICS.get((latest or {}).get("topic"), "")
        body = (latest or {}).get("body") or ""
        w = tk.Toplevel(self.root)
        w.title("New chat on mavan.app")
        w.configure(bg="#0d0d0d")
        w.attributes("-topmost", True)
        w.resizable(False, False)
        w.protocol("WM_DELETE_WINDOW", self._snooze)
        pad = {"padx": 24}
        tk.Label(w, text="NEW CHAT", fg="#ff5a1f", bg="#0d0d0d", font=("Segoe UI", 10, "bold")).pack(anchor="w", pady=(20, 0), **pad)
        tk.Label(w, text="%s is waiting%s" % (name, " (%s)" % topic if topic else ""), fg="white", bg="#0d0d0d",
                 font=("Segoe UI", 16, "bold"), wraplength=420, justify="left").pack(anchor="w", pady=(4, 8), **pad)
        if body:
            tk.Label(w, text="“%s”" % body, fg="#d4d4d4", bg="#0d0d0d", font=("Segoe UI", 11),
                     wraplength=420, justify="left").pack(anchor="w", **pad)
        row = tk.Frame(w, bg="#0d0d0d")
        row.pack(anchor="w", pady=20, **pad)
        tk.Button(row, text="Open chat", command=self._open, bg="#ff5a1f", fg="white", activebackground="#ea4a10",
                  activeforeground="white", relief="flat", font=("Segoe UI", 11, "bold"), padx=18, pady=8).pack(side="left")
        tk.Button(row, text="Snooze 5 min", command=self._snooze, bg="#2b2b2a", fg="white", activebackground="#3d3d3a",
                  activeforeground="white", relief="flat", font=("Segoe UI", 11), padx=14, pady=8).pack(side="left", padx=(10, 0))
        w.update_idletasks()
        x = w.winfo_screenwidth() - w.winfo_reqwidth() - 40
        y = w.winfo_screenheight() - w.winfo_reqheight() - 90
        w.geometry("+%d+%d" % (max(0, x), max(0, y)))
        w.deiconify()
        w.lift()
        try:
            w.focus_force()
        except tk.TclError:
            pass
        self.win = w

    def _hide(self):
        if self.win is not None:
            try:
                self.win.destroy()
            except self.tk.TclError:
                pass
            self.win = None

    def _open(self):
        chat_id = self.chat_id
        self._hide()
        self.on_open(chat_id)

    def _snooze(self):
        self._hide()
        self.on_snooze()

    def show(self, latest):
        self.inbox.put(("show", latest))

    def hide(self):
        self.inbox.put(("hide", None))

    def run(self):
        self.root.mainloop()


class NoPopup:
    """Used when tkinter isn't available: Windows' own message box, on its own thread."""

    def __init__(self, on_open, on_snooze):
        self.on_open, self.on_snooze = on_open, on_snooze
        self.showing = False

    def show(self, latest):
        if self.showing:
            return
        self.showing = True

        def box():
            try:
                name = (latest or {}).get("name") or "Someone"
                text = "%s is waiting in the chat.\n\n“%s”\n\nOpen the chat now? (No = snooze 5 minutes)" % (name, (latest or {}).get("body") or "")
                if IS_WINDOWS:
                    import ctypes

                    # MB_YESNO | MB_ICONINFORMATION | MB_TOPMOST; 6 = Yes
                    answer = ctypes.windll.user32.MessageBoxW(0, text, "New chat on mavan.app", 0x04 | 0x40 | 0x40000)
                    if answer == 6:
                        self.on_open((latest or {}).get("id"))
                    else:
                        self.on_snooze()
                else:
                    print(text)
            finally:
                self.showing = False

        threading.Thread(target=box, daemon=True).start()

    def hide(self):
        pass

    def run(self):
        while True:
            time.sleep(3600)


# ---------------------------------------------------------------- the watcher
class Watcher:
    def __init__(self, cfg, dry_run=False):
        self.api = Api(cfg.get("site") or SITE, cfg["key"])
        self.siren = Siren()
        self.dry_run = dry_run
        self.rung_for = None  # the waiting message we already rang for
        self.rung_at = 0
        self.snoozed_until = 0
        self.lock = threading.Lock()
        try:
            self.popup = Popup(self.open_chat, self.snooze)
        except Exception as e:  # no tkinter or no display
            log.warning("Pop-up window not available (%s); using a message box instead", e)
            self.popup = NoPopup(self.open_chat, self.snooze)

    def open_chat(self, chat_id=None):
        with self.lock:
            self.siren.stop()
            self.snoozed_until = time.time() + SNOOZE_SECONDS
        webbrowser.open(ADMIN_CHAT + ("/" + chat_id if chat_id else ""))
        log.info("Opened the chat in the browser")

    def snooze(self, *_):
        with self.lock:
            self.siren.stop()
            self.snoozed_until = time.time() + SNOOZE_SECONDS
        log.info("Snoozed for 5 minutes")

    def check(self):
        st = self.api.status() or {}
        waiting = int(st.get("waiting") or 0)
        latest = st.get("latest") or None
        with self.lock:
            if not waiting:
                if self.siren.on or self.rung_for:
                    log.info("Chat answered or seen. Alarm off.")
                self.siren.stop()
                self.popup.hide()
                self.rung_for = None
                self.snoozed_until = 0
                return st
            mark = "%s|%s" % ((latest or {}).get("id"), (latest or {}).get("at"))
            now = time.time()
            new_message = mark != self.rung_for
            if new_message:
                self.snoozed_until = 0  # a new message always rings, even when snoozed
            remind = not self.siren.on and now - self.rung_at > REMIND_SECONDS
            if now >= self.snoozed_until and (new_message or remind) and not self.siren.on:
                self.rung_for, self.rung_at = mark, now
                log.info("RING: %s waiting, latest from %s", waiting, (latest or {}).get("name"))
                if not self.dry_run:
                    self.siren.start()
                    self.popup.show(latest)
        return st

    def loop(self):
        delay = POLL_SECONDS
        while True:  # never exits; every error is logged and retried
            try:
                self.check()
                delay = POLL_SECONDS
            except PermissionError as e:
                log.error("%s", e)
                delay = 60
            except Exception as e:
                log.warning("Couldn't check for chats: %s", e)
                delay = min(60, delay * 2)
            time.sleep(delay)

    def run(self):
        log.info("%s %s started. Checking %s every %s seconds.", APP, VERSION, self.api.site, POLL_SECONDS)
        threading.Thread(target=self.loop, daemon=True).start()
        self.popup.run()


# ---------------------------------------------------------------- one copy only
_mutex = None


def single_instance():
    global _mutex
    if not IS_WINDOWS:
        return True
    import ctypes

    _mutex = ctypes.windll.kernel32.CreateMutexW(None, False, "Local\\MavanChatAlarm")
    return ctypes.windll.kernel32.GetLastError() != 183  # ERROR_ALREADY_EXISTS


# ---------------------------------------------------------------- start with Windows
def pythonw():
    exe = sys.executable
    folder, name = os.path.split(exe)
    if name.lower() == "python.exe" and os.path.exists(os.path.join(folder, "pythonw.exe")):
        return os.path.join(folder, "pythonw.exe")
    return exe


def task_xml(script):
    user = os.environ.get("USERDOMAIN", "") + "\\" + os.environ.get("USERNAME", "")
    esc = lambda s: s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")
    # Starts at log-on, and the 5-minute repeat brings it back if it ever stopped
    # (a second copy started while one is running is ignored).
    return """<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Rings when someone writes in the mavan.app live chat.</Description></RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>%(user)s</UserId>
      <Repetition><Interval>PT5M</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition>
    </LogonTrigger>
  </Triggers>
  <Principals><Principal id="Author"><UserId>%(user)s</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings><StopOnIdleEnd>false</StopOnIdleEnd><RestartOnIdle>false</RestartOnIdle></IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>7</Priority>
    <RestartOnFailure><Interval>PT1M</Interval><Count>999</Count></RestartOnFailure>
  </Settings>
  <Actions Context="Author">
    <Exec><Command>%(exe)s</Command><Arguments>"%(script)s"</Arguments><WorkingDirectory>%(dir)s</WorkingDirectory></Exec>
  </Actions>
</Task>
""" % {"user": esc(user), "exe": esc(pythonw()), "script": esc(script), "dir": esc(os.path.dirname(script))}


def install_autostart():
    script = os.path.abspath(__file__)
    if not IS_WINDOWS:
        print("Starting with the computer is set up on Windows only. Run this on your Windows PC.")
        return False
    path = os.path.join(tempfile.gettempdir(), "mavan-chat-alarm-task.xml")
    with open(path, "w", encoding="utf-16") as f:
        f.write(task_xml(script))
    try:
        r = subprocess.run(["schtasks", "/Create", "/TN", APP, "/XML", path, "/F"], capture_output=True, text=True)
    finally:
        try:
            os.remove(path)
        except OSError:
            pass
    if r.returncode == 0:
        subprocess.run(["schtasks", "/Run", "/TN", APP], capture_output=True, text=True)
        print("Done: it now starts by itself every time you log in, and restarts if it ever stops.")
        return True
    # Fallback: the Startup folder (starts at log-on, no automatic restart)
    log.warning("Task Scheduler refused (%s); using the Startup folder", (r.stderr or r.stdout).strip())
    os.makedirs(os.path.dirname(STARTUP_FILE), exist_ok=True)
    with open(STARTUP_FILE, "w", encoding="utf-8") as f:
        f.write('@echo off\r\nstart "" "%s" "%s"\r\n' % (pythonw(), script))
    subprocess.Popen([pythonw(), script], creationflags=0x00000008)  # DETACHED_PROCESS
    print("Done: it now starts by itself every time you log in (Startup folder).")
    return True


def uninstall_autostart():
    if IS_WINDOWS:
        subprocess.run(["schtasks", "/End", "/TN", APP], capture_output=True, text=True)
        subprocess.run(["schtasks", "/Delete", "/TN", APP, "/F"], capture_output=True, text=True)
        if os.path.exists(STARTUP_FILE):
            os.remove(STARTUP_FILE)
    print("Removed. It won't start with Windows any more. (To stop the copy running now, restart the computer.)")


# ---------------------------------------------------------------- commands
def ask_key(cfg):
    print()
    print("Paste your alarm key (mavan.app > admin > Chat > Show my alarm key), then press Enter:")
    key = input("> ").strip()
    if not key:
        print("No key entered.")
        return None
    api = Api(cfg.get("site") or SITE, key)
    try:
        st = api.status()
        print("Connected. Chats waiting right now: %s" % (st or {}).get("waiting", 0))
    except PermissionError as e:
        print(e)
        return None
    except Exception as e:
        print("Couldn't check the key right now (%s). Saving it anyway." % e)
    cfg["key"] = key
    save_config(cfg)
    return key


def pause_if_double_clicked():
    # A double-clicked script closes its window straight away; give time to read it
    if IS_WINDOWS and sys.stdin and sys.stdin.isatty():
        try:
            input("\nPress Enter to close this window.")
        except EOFError:
            pass


def main():
    p = argparse.ArgumentParser(description="Rings when someone writes in the mavan.app live chat.")
    p.add_argument("--install", action="store_true", help="save the key and start with Windows")
    p.add_argument("--uninstall", action="store_true", help="stop starting with Windows")
    p.add_argument("--key", action="store_true", help="change the alarm key")
    p.add_argument("--test", action="store_true", help="play the alarm and show the pop-up once")
    p.add_argument("--status", action="store_true", help="check the connection once")
    p.add_argument("--once", action="store_true", help=argparse.SUPPRESS)
    p.add_argument("--dry-run", action="store_true", help=argparse.SUPPRESS)
    p.add_argument("--site", help=argparse.SUPPRESS)
    a = p.parse_args()

    interactive = bool(sys.stdout) and not os.path.basename(sys.executable).lower().startswith("pythonw")
    setup_logging(console=interactive)
    cfg = load_config()
    if a.site:
        cfg["site"] = a.site.rstrip("/")

    if a.uninstall:
        uninstall_autostart()
        return pause_if_double_clicked()

    # Double-clicked for the first time: set it up
    first_run = not cfg.get("key") and not (a.test or a.status or a.once)
    if a.install or a.key or first_run:
        print("%s %s" % (APP, VERSION))
        if a.key or not cfg.get("key") or a.install:
            if not ask_key(cfg):
                return pause_if_double_clicked()
        if a.install or first_run:
            install_autostart()
        return pause_if_double_clicked()

    if a.test:
        print("Playing the alarm for a few seconds...")
        s = Siren()
        s.start()
        try:
            import tkinter as tk

import utils.transport
import utils.session
            r = tk.Tk()
            r.title(APP)
            r.attributes("-topmost", True)
            tk.Label(r, text="This is what a new chat sounds like.\nClose this window to stop.", padx=30, pady=24, font=("Segoe UI", 12)).pack()
            r.after(8000, r.destroy)
            r.mainloop()
        except Exception:
            time.sleep(5)
        s.stop()
        return

    if not cfg.get("key"):
        print("No alarm key saved yet. Run:  python mavan-chat-alarm.py --install")
        return pause_if_double_clicked()

    if a.status or a.once:
        w = Watcher(cfg, dry_run=True) if a.once else None
        try:
            st = w.check() if w else Api(cfg.get("site") or SITE, cfg["key"]).status()
            print(json.dumps(st, indent=2))
        except Exception as e:
            print("Problem: %s" % e)
            sys.exit(1)
        return

    if not single_instance():
        log.info("Already running; this copy closes.")
        if interactive:
            print("The alarm is already running in the background.")
            pause_if_double_clicked()
        return
    Watcher(cfg, dry_run=a.dry_run).run()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except Exception:
        setup_logging()
        log.exception("Stopped by an error")
        raise
