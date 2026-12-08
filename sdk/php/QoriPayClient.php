<?php

declare(strict_types=1);

namespace QoriPay;

use RuntimeException;

/**
 * Lightweight zero-dependency PHP / Laravel SDK for QoriPay (tUSD8 <-> Bs on QDay Aevum).
 */
class QoriPayClient
{
    private string $baseUrl;
    private string $apiKey;
    private ?string $webhookSecret;

    public function __construct(string $baseUrl, string $apiKey, ?string $webhookSecret = null)
    {
        $this->baseUrl = rtrim($baseUrl, '/');
        $this->apiKey = $apiKey;
        $this->webhookSecret = $webhookSecret;
    }

    /**
     * Create a hosted tUSD8 checkout session quoted in Bolivianos (BOB).
     *
     * @param array{
     *   amount: float|int,
     *   merchant: string,
     *   amountType?: string,
     *   rail?: string,
     *   mode?: string,
     *   memo?: string
     * } $input
     */
    public function createPayment(array $input): array
    {
        $payload = json_encode(array_merge([
            'amountType' => 'BOB',
            'rail' => 'QR_SIMPLE',
            'mode' => 'instant',
        ], $input), JSON_THROW_ON_ERROR);

        $response = $this->request('POST', '/api/v1/orders', $payload);
        if (empty($response['ok']) || empty($response['order'])) {
            throw new RuntimeException($response['error'] ?? 'Failed to create QoriPay payment.');
        }

        $order = $response['order'];
        $order['checkoutUrl'] = $this->baseUrl . ($order['checkoutPath'] ?? '');
        return $order;
    }

    /**
     * Check canonical on-chain settlement status on Aevum Testnet (44005) or local Fork (440050).
     */
    public function getPaymentStatus(string $orderId, string $network = 'aevum'): array
    {
        $path = '/api/v1/payments/' . rawurlencode($orderId) . '?network=' . rawurlencode($network);
        return $this->request('GET', $path);
    }

    /**
     * Verify HMAC webhook signature (`t=...,v1=...`).
     */
    /**
     * Verifies "t=<unix>,v1=<hex>" where v1 = HMAC-SHA256(secret, "{t}.{rawBody}").
     * Rejects timestamps outside $toleranceSeconds (default 300) to block replays.
     */
    public function verifyWebhookSignature(string $rawBody, string $signatureHeader, int $toleranceSeconds = 300): bool
    {
        if ($this->webhookSecret === null || $this->webhookSecret === '') {
            throw new RuntimeException('webhookSecret must be configured.');
        }

        $pairs = [];
        foreach (explode(',', $signatureHeader) as $segment) {
            $kv = explode('=', trim($segment), 2);
            if (count($kv) === 2) {
                $pairs[$kv[0]] = $kv[1];
            }
        }
        if (empty($pairs['v1']) || !isset($pairs['t']) || !ctype_digit($pairs['t'])) {
            return false;
        }
        $t = (int) $pairs['t'];
        if (abs(time() - $t) > $toleranceSeconds) {
            return false;
        }

        $expected = hash_hmac('sha256', $t . '.' . $rawBody, $this->webhookSecret);
        return hash_equals($expected, $pairs['v1']);
    }

    private function request(string $method, string $path, ?string $body = null): array
    {
        $ch = curl_init($this->baseUrl . $path);
        if ($ch === false) {
            throw new RuntimeException('Unable to initialize cURL.');
        }

        $headers = [
            'Content-Type: application/json',
            'x-api-key: ' . $this->apiKey,
        ];

        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_TIMEOUT => 15,
        ]);

        if ($body !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        }

        $raw = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);

        if ($raw === false) {
            throw new RuntimeException('HTTP request failed: ' . $err);
        }

        $decoded = json_decode((string) $raw, true);
        if (!is_array($decoded) || $status >= 400) {
            $msg = is_array($decoded) ? ($decoded['error'] ?? 'Request failed') : 'Invalid JSON';
            throw new RuntimeException("QoriPay API error ({$status}): {$msg}");
        }

        return $decoded;
    }
}
