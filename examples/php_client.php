<?php
/**
 * CodeVibe WA - PHP Client Example
 * Requer: PHP 8.1+, ext-curl, ext-json
 * Composer: composer require guzzlehttp/guzzle
 */

require_once 'vendor/autoload.php';

use GuzzleHttp\Client;
use GuzzleHttp\Exception\RequestException;

class CodeVibeWAClient
{
    private Client $http;
    private string $baseUrl;
    private string $apiPrefix = '/api/v1';
    private ?string $apiKey;

    public function __construct(string $baseUrl = 'http://localhost:3000', ?string $apiKey = null)
    {
        $this->baseUrl = rtrim($baseUrl, '/');
        $this->apiKey = $apiKey;
        
        $this->http = new Client([
            'base_uri' => $this->baseUrl,
            'timeout' => 30,
            'headers' => [
                'Content-Type' => 'application/json',
                'Accept' => 'application/json',
            ] + ($apiKey ? ['Authorization' => "Bearer $apiKey"] : []),
        ]);
    }

    private function request(string $method, string $endpoint, array $options = []): array
    {
        try {
            $response = $this->http->request($method, $this->apiPrefix . $endpoint, $options);
            return json_decode($response->getBody()->getContents(), true);
        } catch (RequestException $e) {
            $body = $e->getResponse() ? json_decode($e->getResponse()->getBody()->getContents(), true) : null;
            throw new Exception(
                $body['error']['message'] ?? $e->getMessage(),
                $e->getCode() ?: 500
            );
        }
    }

    // ==================== SESSÕES ====================

    /**
     * Cria nova sessão WhatsApp
     * @return array{id: string, name: string, status: string, phone_number?: string, profile_name?: string, qr_code?: string}
     */
    public function createSession(string $name, array $metadata = []): array
    {
        $data = $this->request('POST', '/sessions', [
            'json' => ['name' => $name, 'metadata' => $metadata],
        ]);
        return $data['data'];
    }

    /** @return array<int, array{id: string, name: string, status: string, phone_number?: string, profile_name?: string}> */
    public function listSessions(): array
    {
        $data = $this->request('GET', '/sessions');
        return $data['data'];
    }

    public function getSession(string $sessionId): array
    {
        $data = $this->request('GET', "/sessions/$sessionId");
        return $data['data'];
    }

    public function deleteSession(string $sessionId): bool
    {
        $this->request('DELETE', "/sessions/$sessionId");
        return true;
    }

    public function restartSession(string $sessionId): array
    {
        $data = $this->request('POST', "/sessions/$sessionId/restart");
        return $data['data'];
    }

    // ==================== AUTENTICAÇÃO ====================

    /**
     * Obtém QR Code para conexão
     * @return array{status: string, qrcode?: string, session: array, message?: string}
     */
    public function getQRCode(string $sessionId): array
    {
        $data = $this->request('GET', '/auth/qrcode', [
            'query' => ['sessionId' => $sessionId],
        ]);
        return $data['data'];
    }

    public function getConnectionStatus(string $sessionId): array
    {
        $data = $this->request('GET', '/auth/status', [
            'query' => ['sessionId' => $sessionId],
        ]);
        return $data['data']['session'];
    }

    /**
     * Aguarda conexão (polling) e salva QR Code como imagem
     */
    public function waitForConnection(string $sessionId, int $timeout = 120, int $interval = 3): array
    {
        $start = time();
        
        while (time() - $start < $timeout) {
            $result = $this->getQRCode($sessionId);
            
            if ($result['status'] === 'connected') {
                return $this->getSession($sessionId);
            }
            
            if ($result['status'] === 'qr_ready' && !empty($result['qrcode'])) {
                echo "📱 QR Code gerado! Escaneie com seu WhatsApp\n";
                $this->saveQRCodeImage($result['qrcode'], "qrcode_{$sessionId}.png");
            }
            
            sleep($interval);
        }
        
        throw new Exception("Timeout aguardando conexão da sessão $sessionId");
    }

    private function saveQRCodeImage(string $base64Data, string $filename): void
    {
        // Remove prefixo data:image/png;base64,
        if (strpos($base64Data, ',') !== false) {
            $base64Data = explode(',', $base64Data)[1];
        }
        
        $imgData = base64_decode($base64Data);
        file_put_contents($filename, $imgData);
        echo "💾 QR Code salvo em: " . realpath($filename) . "\n";
    }

    // ==================== MENSAGENS ====================

    /**
     * Envia mensagem de texto
     * @return array{message_id: string, status: string, timestamp: int}
     */
    public function sendMessage(
        string $sessionId,
        string $number,
        string $message,
        ?string $quotedMessageId = null
    ): array {
        $payload = [
            'sessionId' => $sessionId,
            'number' => $number,
            'message' => $message,
        ];
        
        if ($quotedMessageId) {
            $payload['options'] = ['quotedMessageId' => $quotedMessageId];
        }
        
        $data = $this->request('POST', '/messages/send', ['json' => $payload]);
        return $data['data'];
    }

    /**
     * Envia para múltiplos números
     * @return array<int, array{message_id: string, status: string, timestamp: int}>
     */
    public function sendBulk(
        string $sessionId,
        array $numbers,
        string $message,
        float $delaySeconds = 1.0
    ): array {
        $results = [];
        
        foreach ($numbers as $number) {
            try {
                $result = $this->sendMessage($sessionId, $number, $message);
                $results[] = $result;
                echo "✅ Enviado para $number: {$result['message_id']}\n";
            } catch (Exception $e) {
                echo "❌ Falha para $number: {$e->getMessage()}\n";
                $results[] = ['message_id' => '', 'status' => 'failed', 'timestamp' => 0];
            }
            
            if ($delaySeconds > 0) {
                usleep($delaySeconds * 1_000_000);
            }
        }
        
        return $results;
    }
}

// ==================== EXEMPLO DE USO ====================

$baseUrl = $_ENV['CODEVIBE_URL'] ?? 'http://localhost:3000';
$apiKey = $_ENV['CODEVIBE_API_KEY'] ?? null;

$client = new CodeVibeWAClient($baseUrl, $apiKey);

echo "🚀 CodeVibe WA PHP Client\n";
echo str_repeat("=", 40) . "\n";

try {
    // 1. Criar sessão
    echo "\n1️⃣ Criando sessão...\n";
    $session = $client->createSession('Meu Bot WhatsApp', ['project' => 'demo']);
    echo "✅ Sessão criada: {$session['id']} - {$session['name']}\n";
    
    // 2. Aguardar conexão
    echo "\n2️⃣ Aguardando conexão WhatsApp...\n";
    echo "   Escaneie o QR Code que será salvo como 'qrcode_<session_id>.png'\n";
    
    $connected = $client->waitForConnection($session['id'], 180);
    echo "\n✅ Conectado! Número: {$connected['phone_number']}\n";
    echo "   Perfil: {$connected['profile_name']}\n";
    
    // 3. Enviar mensagem
    echo "\n3️⃣ Enviando mensagem de teste...\n";
    $testNumber = $_ENV['TEST_WHATSAPP_NUMBER'] ?? '5511999999999';
    
    $result = $client->sendMessage(
        $session['id'],
        $testNumber,
        '🤖 Olá! Esta é uma mensagem de teste via CodeVibe WA API + PHP!'
    );
    echo "✅ Mensagem enviada! ID: {$result['message_id']}, Status: {$result['status']}\n";
    
    // 4. Listar sessões
    echo "\n4️⃣ Sessões ativas:\n";
    $sessions = $client->listSessions();
    foreach ($sessions as $s) {
        echo "   - {$s['name']} ({$s['id']}) - {$s['status']}\n";
    }

} catch (Exception $e) {
    echo "❌ Erro: {$e->getMessage()}\n";
    exit(1);
}