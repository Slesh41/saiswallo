"""SaiSwallo bot: точка входа в мини-приложение. aiogram 3.

Два режима:
  * webhook (по умолчанию, для Render): нужен публичный URL
  * polling (локально): USE_WEBHOOK=0

Переменные окружения:
  BOT_TOKEN      — токен из BotFather (обязательно)
  APP_URL        — ссылка на мини-приложение
  BASE_URL       — публичный адрес этого сервиса (на Render подставляется сам)
  USE_WEBHOOK    — 1/0, по умолчанию 1
  PORT           — порт для HTTP-сервера (Render задаёт сам)
"""

import asyncio
import hashlib
import hmac
import json
import logging
import os
import time
import urllib.parse

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.filters import Command
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    Message,
    WebAppInfo,
)
from aiogram.webhook.aiohttp_server import SimpleRequestHandler, setup_application
from aiohttp import web

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("saiswallo")

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
APP_URL = os.getenv("APP_URL", "https://slesh41.github.io/saiswallo/").strip()
DEFAULT_BASE = "https://saiswallo-bot.onrender.com"
BASE_URL = (os.getenv("RENDER_EXTERNAL_URL") or os.getenv("BASE_URL") or DEFAULT_BASE).rstrip("/")
USE_WEBHOOK = os.getenv("USE_WEBHOOK", "1") != "0"
PORT = int(os.getenv("PORT", "8080"))

WEBHOOK_SECRET = hashlib.sha256(BOT_TOKEN.encode()).hexdigest()[:24]
WEBHOOK_PATH = f"/webhook/{WEBHOOK_SECRET}"

dp = Dispatcher()

WELCOME = (
    "<b>SaiSwallo</b>\n\n"
    "Трекер привычек с неоновыми сетками: отмечай выполнение, "
    "следи за серией и смотри статистику.\n\n"
    "Нажми кнопку ниже — приложение откроется внутри Telegram."
)

HELP = (
    "<b>Как пользоваться</b>\n\n"
    "1. «Открыть трекер» — запуск приложения.\n"
    "2. Круглая кнопка «+» — новая привычка.\n"
    "3. Тап по кружку-галочке — отметить день.\n"
    "4. Долгое нажатие на карточку — сортировка.\n"
    "5. Вкладка «Статистика» — серии, проценты, дни недели.\n\n"
    "Данные хранятся в телефоне, на сервер не уходят."
)


def app_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="Открыть трекер", web_app=WebAppInfo(url=APP_URL))]
        ]
    )


@dp.message(Command("start"))
async def cmd_start(message: Message) -> None:
    await message.answer(WELCOME, reply_markup=app_keyboard())


@dp.message(Command("help"))
async def cmd_help(message: Message) -> None:
    await message.answer(HELP, reply_markup=app_keyboard())


async def on_startup(bot: Bot) -> None:
    log.info("startup: BASE_URL=%s, APP_URL=%s", BASE_URL, APP_URL)
    try:
        await bot.set_chat_menu_button(
            menu_button=MenuButtonWebApp(text="Трекер", web_app=WebAppInfo(url=APP_URL))
        )
        log.info("меню-кнопка установлена")
    except Exception as e:
        log.exception("не удалось поставить меню-кнопку: %s", e)

    url = f"{BASE_URL}{WEBHOOK_PATH}"
    try:
        await bot.set_webhook(url, secret_token=WEBHOOK_SECRET, drop_pending_updates=True)
        info = await bot.get_webhook_info()
        log.info("webhook: %s | telegram говорит: %s", url, info.url or "ПУСТО")
    except Exception as e:
        log.exception("не удалось установить вебхук: %s", e)


async def on_shutdown(bot: Bot) -> None:
    if USE_WEBHOOK:
        await bot.delete_webhook()


# ---------------------------- напоминания ----------------------------

PLANS: dict[int, dict] = {}
PLANS_PATH = os.getenv("PLANS_PATH", os.path.join(os.path.dirname(os.path.abspath(__file__)), "plans.json"))
REMIND_WINDOW_MIN = 90
LAST_TICK = 0.0
REMINDER_TASK = None


def load_plans() -> None:
    try:
        with open(PLANS_PATH, encoding="utf-8") as f:
            data = json.load(f)
        for k, v in data.items():
            PLANS[int(k)] = v
        log.info("расписаний загружено: %s", len(PLANS))
    except FileNotFoundError:
        pass
    except Exception as e:
        log.warning("не смог прочитать расписания: %s", e)


def save_plans() -> None:
    try:
        with open(PLANS_PATH, "w", encoding="utf-8") as f:
            json.dump({str(k): v for k, v in PLANS.items()}, f, ensure_ascii=False)
    except Exception as e:
        log.warning("не смог сохранить расписания: %s", e)


def verify_init_data(init_data: str) -> int | None:
    """Проверка подписи Telegram WebApp. Возвращает user_id или None."""
    try:
        pairs = dict(urllib.parse.parse_qsl(init_data or "", strict_parsing=True))
        received = pairs.pop("hash", None)
        if not received:
            return None
        check_string = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
        secret = hmac.new(b"WebAppData", BOT_TOKEN.encode(), hashlib.sha256).digest()
        calc = hmac.new(secret, check_string.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(calc, received):
            return None
        user = json.loads(pairs.get("user", "{}"))
        uid = int(user.get("id") or 0)
        return uid or None
    except Exception:
        return None


async def reminder_loop(bot: Bot) -> None:
    """Раз в 30 секунд смотрит, чьё время подошло, и догоняет пропущенное."""
    global LAST_TICK
    while True:
        try:
            LAST_TICK = time.time()
            for uid, rec in list(PLANS.items()):
                offset = int(rec.get("offset", 180))
                local = time.gmtime(time.time() + offset * 60)
                now_min = local.tm_hour * 60 + local.tm_minute
                day = time.strftime("%Y-%m-%d", local)
                sent = rec.setdefault("sent", {})
                done = sent.setdefault(day, [])
                for i, block in enumerate(rec.get("blocks", [])):
                    if i in done:
                        continue
                    start = int(block.get("start", -1))
                    if start < 0 or now_min < start or now_min - start > REMIND_WINDOW_MIN:
                        continue
                    text = f"⏰ {block.get('title', 'Пора привычку')} — {start // 60:02d}:{start % 60:02d}"
                    try:
                        await bot.send_message(
                            uid,
                            text,
                            reply_markup=InlineKeyboardMarkup(
                                inline_keyboard=[[InlineKeyboardButton(text="Открыть трекер", web_app=WebAppInfo(url=APP_URL))]]
                            ),
                        )
                        done.append(i)
                        rec["last_error"] = None
                        log.info("напоминание отправлено %s: %s", uid, text)
                    except Exception as e:
                        rec["last_error"] = str(e)[:180]
                        log.warning("не смог отправить напоминание %s: %s", uid, e)
                # чистим старые дни
                for old_day in [d for d in sent if d != day][:7]:
                    sent.pop(old_day, None)
            save_plans()
        except Exception as e:
            log.exception("сбой цикла напоминаний: %s", e)
        await asyncio.sleep(30)


def build_bot() -> Bot:
    return Bot(
        token=BOT_TOKEN,
        default=DefaultBotProperties(parse_mode="HTML"),
    )


def create_app(bot: Bot | None = None) -> web.Application:
    bot = bot or build_bot()

    app = web.Application()
    SimpleRequestHandler(dispatcher=dp, bot=bot, secret_token=WEBHOOK_SECRET).register(
        app, path=WEBHOOK_PATH
    )

    async def health(_request: web.Request) -> web.Response:
        return web.Response(text="SaiSwallo bot is running")

    async def boot(_app: web.Application) -> None:
        try:
            await on_startup(bot)
        except Exception as e:
            log.exception("ошибка на старте: %s", e)
        load_plans()
        global REMINDER_TASK
        REMINDER_TASK = asyncio.create_task(reminder_loop(bot))
        log.info("цикл напоминаний запущен")

    async def status(_request: web.Request) -> web.Response:
        data = {
            "base_url": BASE_URL,
            "app_url": APP_URL,
            "token_present": bool(BOT_TOKEN),
            "webhook_path": WEBHOOK_PATH,
        }
        try:
            info = await bot.get_webhook_info()
            data["webhook_url"] = info.url
            data["pending_updates"] = info.pending_update_count
            data["last_error"] = info.last_error_message
        except Exception as e:
            data["webhook_error"] = str(e)[:300]
        return web.json_response(data)

    async def cors(request: web.Request, response: web.Response) -> web.Response:
        response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type"
        response.headers["Access-Control-Allow-Methods"] = "POST, GET, OPTIONS"
        return response

    async def api_plan_options(_request: web.Request) -> web.Response:
        return web.Response(headers={
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Content-Type",
            "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
        })

    async def api_plan(request: web.Request) -> web.Response:
        try:
            data = await request.json()
        except Exception:
            return web.json_response({"ok": False, "error": "bad json"}, status=400)
        uid = verify_init_data(str(data.get("initData", "")))
        if not uid:
            return web.json_response({"ok": False, "error": "bad auth"}, status=403)
        blocks = []
        for b in data.get("blocks", [])[:64]:
            try:
                blocks.append({
                    "start": max(0, min(1439, int(b.get("start", 0)))),
                    "title": str(b.get("title", "Привычка"))[:60],
                })
            except Exception:
                continue
        prev = PLANS.get(uid, {})
        PLANS[uid] = {
            "blocks": blocks,
            "offset": int(data.get("offset", prev.get("offset", 180))),
            "sent": prev.get("sent", {}),
        }
        save_plans()
        log.info("расписание %s: %s блоков", uid, len(blocks))
        return web.json_response({"ok": True, "count": len(blocks)}, headers={"Access-Control-Allow-Origin": "*"})

    async def api_plan_status(_request: web.Request) -> web.Response:
        now = time.time()
        details = []
        for uid, rec in PLANS.items():
            offset = int(rec.get("offset", 180))
            local = time.gmtime(now + offset * 60)
            day = time.strftime("%Y-%m-%d", local)
            details.append({
                "times": [f"{b['start'] // 60:02d}:{b['start'] % 60:02d}" for b in rec.get("blocks", [])],
                "offset_min": offset,
                "sent_today": len(rec.get("sent", {}).get(day, [])),
                "last_error": rec.get("last_error"),
            })
        return web.json_response({
            "users": len(PLANS),
            "blocks": sum(len(v.get("blocks", [])) for v in PLANS.values()),
            "reminders": sum(len(v.get("blocks", [])) for v in PLANS.values()),
            "loop_alive_sec_ago": round(now - LAST_TICK) if LAST_TICK else None,
            "server_utc": time.strftime("%H:%M:%S", time.gmtime(now)),
            "details": details,
        }, headers={"Access-Control-Allow-Origin": "*"})

    app.router.add_get("/", health)
    app.router.add_get("/status", status)
    app.router.add_post("/api/plan", api_plan)
    app.router.add_route("OPTIONS", "/api/plan", api_plan_options)
    app.router.add_get("/api/plan", api_plan_status)
    app.on_response_prepare.append(cors)
    app.on_startup.append(boot)
    setup_application(app, dp, bot=bot)
    return app


def run_webhook() -> None:
    app = create_app()
    web.run_app(app, host="0.0.0.0", port=PORT)


async def run_polling() -> None:
    bot = build_bot()
    dp.startup.register(on_startup)
    await bot.delete_webhook(drop_pending_updates=True)
    await dp.start_polling(bot)


def main() -> None:
    if not BOT_TOKEN:
        raise SystemExit("Не задан BOT_TOKEN")
    log.info("режим: %s, приложение: %s", "webhook" if USE_WEBHOOK else "polling", APP_URL)
    if USE_WEBHOOK:
        run_webhook()
    else:
        asyncio.run(run_polling())


if __name__ == "__main__":
    main()
