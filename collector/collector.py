import os
import time
import requests
from pathlib import Path
from dotenv import load_dotenv

env_path = Path(__file__).parent / ".env"
load_dotenv(dotenv_path=env_path, override=True)

SHELLY_SERVER = os.getenv("SHELLY_SERVER")
SHELLY_AUTH_KEY = os.getenv("SHELLY_AUTH_KEY")
SHELLY_DEVICE_ID = os.getenv("SHELLY_DEVICE_ID")        # Shelly EM (Rede)
SHELLY_PM_DEVICE_ID = os.getenv("SHELLY_PM_DEVICE_ID")  # Shelly PM (Produção Solar)

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")


def ler_shelly_em_cloud():
    """Lê a potência da rede no Shelly EM através da Shelly Cloud API."""
    try:
        url = f"{SHELLY_SERVER}/device/status"
        payload = {"id": SHELLY_DEVICE_ID, "auth_key": SHELLY_AUTH_KEY}
        res = requests.post(url, data=payload, timeout=10)
        res.raise_for_status()
        dados = res.json()

        if dados.get("isok"):
            return float(dados["data"]["device_status"]["emeters"][0]["power"])

        print(f"[Erro Shelly EM Cloud] {dados}")
        return None
    except Exception as e:
        print(f"[Erro Shelly EM Cloud] {e}")
        return None


def ler_shelly_pm_cloud():
    """Lê a produção solar num Shelly PM (Gen1, Plus ou Mini) via Shelly Cloud API."""
    try:
        url = f"{SHELLY_SERVER}/device/status"
        payload = {"id": SHELLY_PM_DEVICE_ID, "auth_key": SHELLY_AUTH_KEY}
        res = requests.post(url, data=payload, timeout=10)
        res.raise_for_status()
        dados = res.json()

        if dados.get("isok"):
            status = dados["data"]["device_status"]

            # Gen3 / Shelly PM Mini
            if "pm1:0" in status:
                return max(0.0, float(status["pm1:0"]["apower"]))
            # Gen2 / Shelly Plus 1PM
            if "switch:0" in status:
                return max(0.0, float(status["switch:0"]["apower"]))
            # Gen1 / Shelly 1PM
            if "meters" in status:
                return max(0.0, float(status["meters"][0]["power"]))
            # Caso seja outro Shelly EM
            if "emeters" in status:
                return max(0.0, float(status["emeters"][0]["power"]))

            print(f"[Erro Shelly PM] Formato desconhecido: {list(status.keys())}")
            return None

        print(f"[Erro Shelly PM Cloud] {dados}")
        return None
    except Exception as e:
        print(f"[Erro Shelly PM Cloud] {e}")
        return None


def enviar_supabase(producao, rede, casa):
    url = f"{SUPABASE_URL.rstrip('/')}/rest/v1/leituras_energia"
    headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    }
    payload = {
        "producao_w": round(producao, 1),
        "rede_w": round(rede, 1),
        "consumo_casa_w": round(casa, 1),
    }
    res = requests.post(url, json=payload, headers=headers, timeout=10)
    if res.status_code in (200, 201):
        print(f"Enviado -> Solar: {producao:.0f}W | Rede: {rede:.0f}W | Casa: {casa:.0f}W")
    else:
        print(f"[Erro Supabase] {res.status_code}: {res.text}")


if __name__ == "__main__":
    p_rede = ler_shelly_em_cloud()
    time.sleep(2)  # Respeita o limite de 1 pedido/segundo da Shelly Cloud
    p_solar = ler_shelly_pm_cloud()

    if p_rede is not None and p_solar is not None:
        p_casa = max(0.0, p_solar + p_rede)
        enviar_supabase(p_solar, p_rede, p_casa)