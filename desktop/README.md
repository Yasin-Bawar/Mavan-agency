# Mavan chat alarm (Windows)

A small Python app that rings loudly the moment someone writes in the live chat on mavan.app, even when the admin page is closed. Once installed it starts by itself every time you log in to Windows and keeps running in the background.

The app itself lives at `assets/downloads/mavan-chat-alarm.py`, so the site serves it at `https://www.mavan.app/assets/downloads/mavan-chat-alarm.py`. The admin's **Chat** page links to it. It uses only Python's standard library, so there is nothing to `pip install`.

## Set it up

1. Install Python from python.org. On the first screen, tick **Add python.exe to PATH**.
2. In the admin, open **Chat**, press **Show my alarm key** and copy it.
3. Download the app and save it somewhere it can stay, for example your Documents folder.
4. Double-click it, or open Command Prompt in that folder and run:

   ```
   python mavan-chat-alarm.py --install
   ```

   Paste the key when it asks. It registers a Windows task called **Mavan Chat Alarm** that starts at logon (if Task Scheduler is not allowed, it uses the Startup folder instead) and starts the alarm straight away.

## What it does

- Checks every few seconds whether a chat is waiting for an answer.
- On a new message: plays a loud repeating alarm and shows an always-on-top window with the name, topic and first line. **Open chat** opens that chat in the admin; **Snooze 5 min** quiets it.
- While a chat is still unanswered it rings again every 3 minutes. It stops by itself once someone opens or answers the chat in the admin.
- If the internet drops it keeps trying, waiting up to a minute between tries. If it ever crashes, Windows starts it again.

## Commands

| Command | What it does |
| --- | --- |
| `python mavan-chat-alarm.py --test` | Plays the alarm and shows the pop-up once |
| `python mavan-chat-alarm.py --status` | Checks the connection and the key once |
| `python mavan-chat-alarm.py --key` | Changes the saved alarm key |
| `python mavan-chat-alarm.py --uninstall` | Stops it starting with Windows |

Settings and the log are in `%APPDATA%\MavanChatAlarm` (`config.json`, `alarm.log`).

The alarm key only lets the app see that a chat is waiting (name, topic and the first line), nothing else. If it ever leaks, change `alarm_secret` in Supabase (see `supabase/creators.sql`) and run `--key` with the new one.
