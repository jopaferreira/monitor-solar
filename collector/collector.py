import os
import time
import hashlib
import requests
from pathlib import Path
from dotenv import load_dotenv

# Garante que lê o .env na mesma pasta do collector.py e substitui variáveis antigas
env_path = Path(__file__).parent / ".env"
load_dotenv(dotenv_path=env_path, override=True)

SHELLY_IP = os.getenv("SHELLY_IP")
FOX_API_KEY = os.getenv("FOX_API_KEY")
FOX_SN = os.getenv("FOX_SN")
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
INTERVALO_SEGUNDOS = int(os.getenv("INTERVALO_SEGUNDOS", 60))


def validar_config():
    obrigatorias = [SHELLY_IP, FOX_API_KEY, FOX_SN, SUPABASE_URL, SUPABASE_KEY]
    if any(not v for v in obrigatorias):
        raise ValueError("Faltam variáveis no ficheiro .env. Verifique todas as chaves.")


def ler_shelly_em():
    """Lê a potência da rede no Shelly EM Gen1 (Positivo = Consumo, Negativo = Injeção)."""
    try:
        url = f"http://{SHELLY_IP}/status"
        res = requests.get(url, timeout=5)
        res.raise_for_status()
        dados = res.json()
        return float(dados["emeters"][0]["power"])
    except Exception as e:
        print(f"[Erro Shelly] {e}")
        return None


def ler_foxess_cloud():
    """Lê a produção solar atual através da FoxESS OpenAPI."""
    try:
        path = "/op/v0/device/real/query"
        url = f"https://www.foxesscloud.com{path}"
        timestamp = str(int(time.time() * 1000))

        assinatura_str = f"{path}\\r\\n{FOX_API_KEY}\\r\\n{timestamp}"
        assinatura = hashlib.md5(assinatura_str.encode("utf-8")).hexdigest()

        headers = {
            "token": FOX_API_KEY,
            "timestamp": timestamp,
            "signature": assinatura,
            "lang": "en",
            "Content-Type": "application/json",
        }
        payload = {"sn": FOX_SN, "variables": ["pvPower"]}

        res = requests.post(url, json=payload, headers=headers, timeout=10)
        res.raise_for_status()
        dados = res.json()

        if dados.get("errno") == 0:
            variaveis = dados["result"][0]["datas"]
            for v in variaveis:
                if v["variable"] == "pvPower":
                    return float(v["value"]) * 1000.0
        else:
            print(f"[Erro FoxESS API] Código {dados.get('errno')}: {dados.get('msg')}")
            return None
        return 0.0
    except Exception as e:
        print(f"[Erro FoxESS] {e}")
        return None


def enviar_supabase(producao, rede, casa):
    url = f"{SUPABASE_URL}/rest/v1/leituras_energia"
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
    try:
        res = requests.post(url, json=payload, headers=headers, timeout=10)
        if res.status_code in (200, 201):
            print(f"Enviado -> Solar: {producao:.0f}W | Rede: {rede:.0f}W | Casa: {casa:.0f}W")
        else:
            print(f"[Erro Supabase] {res.status_code}: {res.text}")
    except Exception as e:
        print(f"[Erro Supabase] {e}")


if __name__ == "__main__":
    validar_config()
    print(f"Monitorização iniciada (intervalo: {INTERVALO_SEGUNDOS}s)...")
    while True:
        p_rede = ler_shelly_em()
        p_solar = ler_foxess_cloud()

        if p_rede is not None and p_solar is not None:
            p_casa = max(0.0, p_solar + p_rede)
            enviar_supabase(p_solar, p_rede, p_casa)

        time.sleep(INTERVALO_SEGUNDOS)