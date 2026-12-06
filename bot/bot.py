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
import logging
import os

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

    app.router.add_get("/", health)
    app.router.add_get("/status", status)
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
