<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

const GLOBALCODE_MAIL_SECRET = '__GLOBALCODE_MAIL_SECRET__';

function responder(int $status, array $data): void
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function leerCabecera(string $nombre): string
{
    $clave = 'HTTP_' . strtoupper(str_replace('-', '_', $nombre));
    if (!empty($_SERVER[$clave])) {
        return (string) $_SERVER[$clave];
    }
    if (function_exists('getallheaders')) {
        foreach (getallheaders() as $key => $value) {
            if (strcasecmp((string) $key, $nombre) === 0) {
                return (string) $value;
            }
        }
    }
    return '';
}

function limpiarCabecera(string $valor): string
{
    return trim(str_replace(["\r", "\n"], '', $valor));
}

function codificarCabecera(string $valor): string
{
    return '=?UTF-8?B?' . base64_encode(limpiarCabecera($valor)) . '?=';
}

function correoValido(string $correo): bool
{
    return $correo !== '' && filter_var($correo, FILTER_VALIDATE_EMAIL) !== false;
}

function nombreArchivoSeguro(string $nombre): string
{
    $nombre = limpiarCabecera($nombre);
    $nombre = preg_replace('/[^A-Za-z0-9._-]/', '_', $nombre) ?? 'adjunto';
    $nombre = trim($nombre, '._');
    return $nombre !== '' ? substr($nombre, 0, 120) : 'adjunto';
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    responder(405, ['ok' => false, 'error' => 'Método no permitido']);
}

if (!preg_match('/^[a-f0-9]{24,}$/', GLOBALCODE_MAIL_SECRET)) {
    responder(500, ['ok' => false, 'error' => 'El puente de correo no está configurado']);
}

$secretoRecibido = leerCabecera('X-GlobalCode-Secret');
if ($secretoRecibido === '' || !hash_equals(GLOBALCODE_MAIL_SECRET, $secretoRecibido)) {
    responder(403, ['ok' => false, 'error' => 'No autorizado']);
}

$raw = file_get_contents('php://input');
if ($raw === false) {
    responder(400, ['ok' => false, 'error' => 'No se recibió la solicitud']);
}
if (strlen($raw) > 8 * 1024 * 1024) {
    responder(413, ['ok' => false, 'error' => 'Solicitud demasiado grande']);
}

$data = json_decode($raw, true);
if (!is_array($data)) {
    responder(400, ['ok' => false, 'error' => 'JSON no válido']);
}

$accion = isset($data['action']) ? (string) $data['action'] : 'send';

if ($accion === 'ping') {
    if (!function_exists('mail')) {
        responder(500, [
            'ok' => false,
            'error' => 'La función mail() no está disponible en este servidor',
        ]);
    }
    responder(200, [
        'ok' => true,
        'service' => 'globalcode-cpanel-mail',
        'php' => PHP_VERSION,
    ]);
}

if ($accion !== 'send') {
    responder(400, ['ok' => false, 'error' => 'Acción no válida']);
}

$to = limpiarCabecera((string) ($data['to'] ?? ''));
$subject = limpiarCabecera((string) ($data['subject'] ?? ''));
$html = (string) ($data['html'] ?? '');
$fromEmail = limpiarCabecera((string) ($data['fromEmail'] ?? ''));
$fromName = limpiarCabecera((string) ($data['fromName'] ?? 'CodeGlobal'));
$replyTo = limpiarCabecera((string) ($data['replyTo'] ?? ''));

if (!correoValido($to)) {
    responder(400, ['ok' => false, 'error' => 'Correo destinatario no válido']);
}
if (!correoValido($fromEmail)) {
    responder(400, ['ok' => false, 'error' => 'Correo remitente no válido']);
}
if ($replyTo !== '' && !correoValido($replyTo)) {
    $replyTo = '';
}
if (trim($html) === '') {
    responder(400, ['ok' => false, 'error' => 'El contenido HTML es requerido']);
}
if ($subject === '') {
    $subject = 'Correo de CodeGlobal';
}

$attachments = isset($data['attachments']) && is_array($data['attachments'])
    ? $data['attachments']
    : [];
if (count($attachments) > 5) {
    responder(400, ['ok' => false, 'error' => 'Demasiados adjuntos']);
}

$adjuntos = [];
foreach ($attachments as $item) {
    if (!is_array($item)) {
        continue;
    }
    $contenido = base64_decode((string) ($item['contentBase64'] ?? ''), true);
    if ($contenido === false || $contenido === '') {
        continue;
    }
    $contentType = (string) ($item['contentType'] ?? '');
    if (!preg_match('/^[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+$/', $contentType)) {
        $contentType = 'application/octet-stream';
    }
    $cid = preg_replace('/[^A-Za-z0-9._@-]/', '', (string) ($item['cid'] ?? '')) ?? '';
    $adjuntos[] = [
        'filename' => nombreArchivoSeguro((string) ($item['filename'] ?? 'adjunto')),
        'contentType' => $contentType,
        'cid' => $cid,
        'data' => $contenido,
    ];
}

$headers = [
    'MIME-Version: 1.0',
    'From: ' . codificarCabecera($fromName) . ' <' . $fromEmail . '>',
    'X-Mailer: GlobalCode-CPanel-Bridge',
];
if ($replyTo !== '') {
    $headers[] = 'Reply-To: ' . $replyTo;
}

if (count($adjuntos) === 0) {
    $headers[] = 'Content-Type: text/html; charset=UTF-8';
    $headers[] = 'Content-Transfer-Encoding: base64';
    $body = chunk_split(base64_encode($html), 76, "\r\n");
} else {
    $boundary = '=_GC_' . bin2hex(random_bytes(12));
    $headers[] = 'Content-Type: multipart/related; boundary="' . $boundary . '"';

    $body = '--' . $boundary . "\r\n";
    $body .= "Content-Type: text/html; charset=UTF-8\r\n";
    $body .= "Content-Transfer-Encoding: base64\r\n\r\n";
    $body .= chunk_split(base64_encode($html), 76, "\r\n");

    foreach ($adjuntos as $index => $adjunto) {
        $cid = $adjunto['cid'] !== '' ? $adjunto['cid'] : 'adjunto-' . ($index + 1);
        $body .= '--' . $boundary . "\r\n";
        $body .= 'Content-Type: ' . $adjunto['contentType']
            . '; name="' . $adjunto['filename'] . "\"\r\n";
        $body .= "Content-Transfer-Encoding: base64\r\n";
        $body .= 'Content-ID: <' . $cid . ">\r\n";
        $body .= 'Content-Disposition: inline; filename="'
            . $adjunto['filename'] . "\"\r\n\r\n";
        $body .= chunk_split(base64_encode($adjunto['data']), 76, "\r\n");
    }

    $body .= '--' . $boundary . "--\r\n";
}

$enviado = @mail(
    $to,
    codificarCabecera($subject),
    $body,
    implode("\r\n", $headers),
    '-f' . $fromEmail
);

if (!$enviado) {
    error_log('[globalcode-cpanel-mail] No se pudo enviar correo a ' . $to);
    responder(502, [
        'ok' => false,
        'error' => 'No se pudo enviar el correo mediante el servidor de cPanel',
    ]);
}

responder(200, ['ok' => true]);
