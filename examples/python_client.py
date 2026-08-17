"""
CodeVibe WA - Python Client Example
Instalação: pip install httpx python-dotenv
"""

import os
import base64
import httpx
from pathlib import Path
from typing import Optional, Dict, Any
from dataclasses import dataclass
from dotenv import load_dotenv

load_dotenv()


@dataclass
class Session:
    id: str
    name: str
    status: str
    phone_number: Optional[str] = None
    profile_name: Optional[str] = None
    qr_code: Optional[str] = None


@dataclass
class SendMessageResult:
    message_id: str
    status: str
    timestamp: int


class CodeVibeWAClient:
    def __init__(self, base_url: str = "http://localhost:3000", api_key: Optional[str] = None):
        self.base_url = base_url.rstrip("/")
        self.api_prefix = "/api/v1"
        self.headers = {"Content-Type": "application/json"}
        if api_key:
            self.headers["Authorization"] = f"Bearer {api_key}"
        self.client = httpx.Client(timeout=30.0, headers=self.headers)

    def _request(self, method: str, endpoint: str, **kwargs) -> Dict[str, Any]:
        url = f"{self.base_url}{self.api_prefix}{endpoint}"
        response = self.client.request(method, url, **kwargs)
        response.raise_for_status()
        return response.json()

    # ==================== SESSÕES ====================
    
    def create_session(self, name: str, metadata: Optional[Dict] = None) -> Session:
        """Cria uma nova sessão WhatsApp"""
        data = self._request("POST", "/sessions", json={"name": name, "metadata": metadata})
        return Session(**data["data"])

    def list_sessions(self) -> list[Session]:
        """Lista todas as sessões"""
        data = self._request("GET", "/sessions")
        return [Session(**s) for s in data["data"]]

    def get_session(self, session_id: str) -> Session:
        """Obtém status de uma sessão"""
        data = self._request("GET", f"/sessions/{session_id}")
        return Session(**data["data"])

    def delete_session(self, session_id: str) -> bool:
        """Deleta uma sessão (logout)"""
        self._request("DELETE", f"/sessions/{session_id}")
        return True

    def restart_session(self, session_id: str) -> Session:
        """Reinicia uma sessão (força novo QR Code)"""
        data = self._request("POST", f"/sessions/{session_id}/restart")
        return Session(**data["data"])

    # ==================== AUTENTICAÇÃO ====================
    
    def get_qrcode(self, session_id: str) -> Dict[str, Any]:
        """Obtém QR Code para conexão"""
        return self._request("GET", f"/auth/qrcode", params={"sessionId": session_id})

    def get_connection_status(self, session_id: str) -> Session:
        """Verifica status de conexão"""
        data = self._request("GET", f"/auth/status", params={"sessionId": session_id})
        return Session(**data["data"]["session"])

    def wait_for_connection(self, session_id: str, timeout: int = 120, interval: int = 3) -> Session:
        """Aguarda conexão (polling do QR Code)"""
        import time
        start = time.time()
        
        while time.time() - start < timeout:
            result = self.get_qrcode(session_id)
            
            if result["data"]["status"] == "connected":
                return self.get_session(session_id)
            
            if result["data"]["status"] == "qr_ready" and result["data"]["qrcode"]:
                print("📱 QR Code gerado! Escaneie com seu WhatsApp")
                # Salvar QR Code como imagem
                self.save_qrcode_image(result["data"]["qrcode"], f"qrcode_{session_id}.png")
            
            time.sleep(interval)
        
        raise TimeoutError(f"Timeout aguardando conexão da sessão {session_id}")

    def save_qrcode_image(self, base64_data: str, filename: str) -> Path:
        """Salva QR Code Base64 como arquivo PNG"""
        # Remove prefixo data:image/png;base64,
        if "," in base64_data:
            base64_data = base64_data.split(",")[1]
        
        img_data = base64.b64decode(base64_data)
        path = Path(filename)
        path.write_bytes(img_data)
        print(f"💾 QR Code salvo em: {path.absolute()}")
        return path

    # ==================== MENSAGENS ====================
    
    def send_message(
        self, 
        session_id: str, 
        number: str, 
        message: str,
        quoted_message_id: Optional[str] = None
    ) -> SendMessageResult:
        """Envia mensagem de texto"""
        payload = {
            "sessionId": session_id,
            "number": number,
            "message": message,
        }
        if quoted_message_id:
            payload["options"] = {"quotedMessageId": quoted_message_id}
        
        data = self._request("POST", "/messages/send", json=payload)
        return SendMessageResult(**data["data"])

    def send_bulk(
        self, 
        session_id: str, 
        numbers: list[str], 
        message: str,
        delay_seconds: float = 1.0
    ) -> list[SendMessageResult]:
        """Envia mensagem para múltiplos números (com rate limiting básico)"""
        import time
        results = []
        
        for number in numbers:
            try:
                result = self.send_message(session_id, number, message)
                results.append(result)
                print(f"✅ Enviado para {number}: {result.message_id}")
            except Exception as e:
                print(f"❌ Falha para {number}: {e}")
                results.append(SendMessageResult(message_id="", status="failed", timestamp=0))
            
            if delay_seconds > 0:
                time.sleep(delay_seconds)
        
        return results

    def close(self):
        self.client.close()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


# ==================== EXEMPLO DE USO ====================

def main():
    # Configuração
    BASE_URL = os.getenv("CODEVIBE_URL", "http://localhost:3000")
    API_KEY = os.getenv("CODEVIBE_API_KEY")  # Se usar auth
    
    with CodeVibeWAClient(BASE_URL, API_KEY) as client:
        print("🚀 CodeVibe WA Python Client")
        print("=" * 40)
        
        # 1. Criar sessão
        print("\n1️⃣ Criando sessão...")
        session = client.create_session("Meu Bot WhatsApp", {"project": "demo"})
        print(f"✅ Sessão criada: {session.id} - {session.name}")
        
        # 2. Aguardar conexão (polling automático)
        print("\n2️⃣ Aguardando conexão WhatsApp...")
        print("   Escaneie o QR Code que será salvo como 'qrcode_<session_id>.png'")
        
        try:
            connected_session = client.wait_for_connection(session.id, timeout=180)
            print(f"\n✅ Conectado! Número: {connected_session.phone_number}")
            print(f"   Perfil: {connected_session.profile_name}")
        except TimeoutError as e:
            print(f"❌ {e}")
            return
        
        # 3. Enviar mensagem de teste
        print("\n3️⃣ Enviando mensagem de teste...")
        # Substitua pelo seu número no formato 5511999999999
        test_number = os.getenv("TEST_WHATSAPP_NUMBER", "5511999999999")
        
        result = client.send_message(
            session_id=session.id,
            number=test_number,
            message="🤖 Olá! Esta é uma mensagem de teste via CodeVibe WA API + Python!"
        )
        print(f"✅ Mensagem enviada! ID: {result.message_id}, Status: {result.status}")
        
        # 4. Listar sessões
        print("\n4️⃣ Sessões ativas:")
        sessions = client.list_sessions()
        for s in sessions:
            print(f"   - {s.name} ({s.id[:8]}...) - {s.status}")


if __name__ == "__main__":
    main()