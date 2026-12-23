"""Top-bar tray icon: Start / Stop recording, open dashboard.
Needs:  sudo apt install gir1.2-ayatanaappindicator3-0.1
"""
import threading
import webbrowser

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("AyatanaAppIndicator3", "0.1")
from gi.repository import AyatanaAppIndicator3 as AI  # noqa: E402
from gi.repository import GLib, Gtk  # noqa: E402

from recorder import DASHBOARD, Recorder, fetch_settings, get_model  # noqa: E402

ICONS = {"idle": "audio-input-microphone-symbolic",
         "recording": "media-record-symbolic",
         "processing": "content-loading-symbolic"}
LABELS = {"idle": "", "recording": "● REC", "processing": "…"}


class Tray:
    def __init__(self):
        self.ind = AI.Indicator.new("meet-transcriber", ICONS["idle"], AI.IndicatorCategory.APPLICATION_STATUS)
        self.ind.set_status(AI.IndicatorStatus.ACTIVE)
        self.ind.set_title("DayOS Transcriber")
        self.rec = Recorder(on_status=lambda s: GLib.idle_add(self.set_state, s))

        menu = Gtk.Menu()
        self.toggle = Gtk.MenuItem(label="Start recording")
        self.toggle.connect("activate", self.on_toggle)
        menu.append(self.toggle)
        dash = Gtk.MenuItem(label="Open DayOS")
        dash.connect("activate", lambda *_: webbrowser.open(DASHBOARD))
        menu.append(dash)
        menu.append(Gtk.SeparatorMenuItem())
        quit_ = Gtk.MenuItem(label="Quit")
        quit_.connect("activate", self.on_quit)
        menu.append(quit_)
        menu.show_all()
        self.ind.set_menu(menu)
        threading.Thread(target=lambda: get_model(fetch_settings()["model"]), daemon=True).start()  # preload model

    def set_state(self, s):
        self.ind.set_icon_full(ICONS[s], s)
        self.ind.set_label(LABELS[s], "")
        self.toggle.set_label("Stop recording" if s == "recording" else "Start recording")
        self.toggle.set_sensitive(s != "processing")

    def on_toggle(self, *_):
        if self.rec.running:
            threading.Thread(target=self.rec.stop, daemon=True).start()
        else:
            self.rec.start()

    def on_quit(self, *_):
        if self.rec.running:
            self.rec.stop()
            self.rec.wait()
        Gtk.main_quit()


if __name__ == "__main__":
    Tray()
    Gtk.main()
