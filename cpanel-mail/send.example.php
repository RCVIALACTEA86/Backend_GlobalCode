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

function escaparComillas(string $valor): string
{
    return str_replace(['\\', '"'], ['\\\\', '\\"'], $valor);
}

function construirFromHeader(string $nombre, string $correo): string
{
    $nombre = limpiarCabecera($nombre);
    if ($nombre === '') {
        $nombre = $correo;
    }

    if (preg_match('/^[\x20-\x7E]+$/', $nombre) === 1) {
        return '"' . escaparComillas($nombre) . '" <' . $correo . '>';
    }

    $nombre = preg_replace('/[<>()\[\]:;@\\\\,."\r\n]/', ' ', $nombre) ?? '';
    $nombre = trim(preg_replace('/\s+/', ' ', $nombre) ?? '');
    if ($nombre === '') {
        return '"' . escaparComillas($correo) . '" <' . $correo . '>';
    }

    return codificarCabecera($nombre) . ' <' . $correo . '>';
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

function smtpLeer($fp, array $esperados): array
{
    $lineas = [];
    while (!feof($fp)) {
        $linea = fgets($fp, 2048);
        if ($linea === false) {
            break;
        }
        $linea = rtrim($linea, "\r\n");
        $lineas[] = $linea;
        if (strlen($linea) < 4 || $linea[3] !== '-') {
            break;
        }
    }

    if (count($lineas) === 0) {
        throw new RuntimeException('El servidor SMTP cerró la conexión sin responder');
    }

    $codigo = (int) substr($lineas[0], 0, 3);
    if (!in_array($codigo, $esperados, true)) {
        throw new RuntimeException('Error SMTP: ' . implode(' | ', $lineas));
    }

    return $lineas;
}

function escribirTodo($fp, string $data): void
{
    $total = strlen($data);
    $escrito = 0;
    while ($escrito < $total) {
        $parte = @fwrite($fp, substr($data, $escrito));
        if ($parte === false || $parte === 0) {
            throw new RuntimeException('No se pudo escribir al servidor SMTP');
        }
        $escrito += $parte;
    }
}

function smtpEnviar($fp, string $comando, array $esperados): array
{
    escribirTodo($fp, $comando . "\r\n");
    return smtpLeer($fp, $esperados);
}

function esHostLoopback(string $host): bool
{
    $limpio = strtolower(trim($host, '[]'));
    return $limpio === 'localhost' || $limpio === '127.0.0.1' || $limpio === '::1';
}

function obtenerHostnameServidor(): string
{
    $actual = gethostname();
    if (!is_string($actual) || $actual === '') {
        return '';
    }
    $limpio = preg_replace('/[^A-Za-z0-9.-]/', '', trim($actual)) ?? '';
    return strpos($limpio, '.') !== false && !esHostLoopback($limpio) ? $limpio : '';
}

function construirCandidatosSmtp(string $host, string $user): array
{
    $candidatos = [];
    $vistos = [];

    $agregar = static function (string $connectHost, string $peerName) use (&$candidatos, &$vistos): void {
        $connectHost = trim($connectHost);
        $peerName = trim($peerName);
        if ($connectHost === '' || $peerName === '' || esHostLoopback($peerName)) {
            return;
        }
        $clave = strtolower($connectHost . '|' . $peerName);
        if (isset($vistos[$clave])) {
            return;
        }
        $vistos[$clave] = true;
        $candidatos[] = [
            'connectHost' => $connectHost,
            'peerName' => $peerName,
        ];
    };

    // 1. Intento directo al host configurado (p. ej. mxmexsrv100.edr.com.mx o SMTP externo)
    if (!esHostLoopback($host)) {
        $agregar($host, $host);
        // 2. Fallback por loopback local conservando SNI y validación TLS del dominio (p. ej. mail.etronic.com.mx)
        $agregar('127.0.0.1', $host);
    }

    // 3. Fallback usando el dominio del correo usuario sobre loopback local
    $posArroba = strpos($user, '@');
    if ($posArroba !== false) {
        $dominioUsuario = preg_replace('/[^A-Za-z0-9.-]/', '', substr($user, $posArroba + 1)) ?? '';
        if ($dominioUsuario !== '' && strpos($dominioUsuario, '.') !== false && !esHostLoopback($dominioUsuario)) {
            $agregar('127.0.0.1', 'mail.' . $dominioUsuario);
            $agregar('127.0.0.1', $dominioUsuario);
        }
    }

    // 4. Fallback al hostname propio del servidor cPanel (WHM Service SSL) directo y por loopback
    $serverHostname = obtenerHostnameServidor();
    if ($serverHostname !== '') {
        $agregar($serverHostname, $serverHostname);
        $agregar('127.0.0.1', $serverHostname);
    }

    return $candidatos;
}

function smtpAbrirCanal(
    string $connectHost,
    string $peerName,
    int $port,
    bool $secure,
    string $ehloHost
): array {
    $contexto = stream_context_create([
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
            'allow_self_signed' => false,
            'peer_name' => $peerName,
            'SNI_enabled' => true,
        ],
    ]);

    $transporte = $secure ? 'ssl://' : 'tcp://';
    $objetivo = strpos($connectHost, ':') !== false && $connectHost[0] !== '['
        ? '[' . $connectHost . ']'
        : $connectHost;

    $errno = 0;
    $errstr = '';
    $fp = @stream_socket_client(
        $transporte . $objetivo . ':' . $port,
        $errno,
        $errstr,
        15,
        STREAM_CLIENT_CONNECT,
        $contexto
    );
    if ($fp === false) {
        $detalle = $errstr !== '' ? $errstr : 'error ' . $errno;
        throw new RuntimeException(
            'No se pudo conectar al servidor SMTP (' . $connectHost . ':' . $port . '): ' . $detalle
        );
    }
    stream_set_timeout($fp, 20);

    try {
        smtpLeer($fp, [220]);
        $respuestaEhlo = smtpEnviar($fp, 'EHLO ' . $ehloHost, [250]);

        if (!$secure) {
            $texto = strtoupper(implode(' ', $respuestaEhlo));
            if (strpos($texto, 'STARTTLS') !== false) {
                smtpEnviar($fp, 'STARTTLS', [220]);
                $ok = @stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT);
                if ($ok !== true) {
                    throw new RuntimeException(
                        'No se pudo iniciar TLS con el servidor SMTP (' . $connectHost . ' / ' . $peerName . ')'
                    );
                }
                $respuestaEhlo = smtpEnviar($fp, 'EHLO ' . $ehloHost, [250]);
            }
        }

        return [
            'fp' => $fp,
            'ehlo' => $respuestaEhlo,
            'connectHost' => $connectHost,
            'peerName' => $peerName,
        ];
    } catch (Throwable $error) {
        @fclose($fp);
        throw $error;
    }
}

function smtpConectar(array $smtp): array
{
    $host = limpiarCabecera((string) ($smtp['host'] ?? ''));
    $port = (int) ($smtp['port'] ?? 0);
    $secure = !empty($smtp['secure']);
    $user = limpiarCabecera((string) ($smtp['user'] ?? ''));
    $password = (string) ($smtp['password'] ?? '');

    if ($host === '' || $port < 1 || $port > 65535 || !correoValido($user) || $password === '') {
        throw new RuntimeException('La configuración SMTP del remitente está incompleta');
    }
    if (!function_exists('stream_socket_client')) {
        throw new RuntimeException('PHP no tiene habilitado stream_socket_client');
    }

    $ehloHost = gethostname();
    if (!is_string($ehloHost) || $ehloHost === '') {
        $ehloHost = 'localhost';
    }
    $ehloHost = preg_replace('/[^A-Za-z0-9.-]/', '', $ehloHost) ?? 'localhost';
    if ($ehloHost === '') {
        $ehloHost = 'localhost';
    }

    $candidatos = construirCandidatosSmtp($host, $user);
    if (count($candidatos) === 0) {
        $candidatos[] = [
            'connectHost' => $host,
            'peerName' => $host,
        ];
    }

    $canal = null;
    $erroresConexion = [];
    foreach ($candidatos as $candidato) {
        try {
            $canal = smtpAbrirCanal(
                $candidato['connectHost'],
                $candidato['peerName'],
                $port,
                $secure,
                $ehloHost
            );
            break;
        } catch (Throwable $error) {
            $erroresConexion[] = $error->getMessage();
        }
    }

    if ($canal === null) {
        throw new RuntimeException(
            count($erroresConexion) > 0
                ? implode(' | ', $erroresConexion)
                : 'No se pudo conectar al servidor SMTP'
        );
    }

    $fp = $canal['fp'];
    $respuestaEhlo = $canal['ehlo'];

    try {
        $capacidades = strtoupper(implode(' ', $respuestaEhlo));
        $usaPlain = preg_match('/AUTH[ =][^\r\n]*PLAIN/', $capacidades) === 1;

        if ($usaPlain) {
            $token = base64_encode("\0" . $user . "\0" . $password);
            $respuestaAuth = smtpEnviar($fp, 'AUTH PLAIN ' . $token, [235, 334]);
            $codigoAuth = (int) substr($respuestaAuth[0], 0, 3);
            if ($codigoAuth === 334) {
                smtpEnviar($fp, $token, [235]);
            }
        } else {
            smtpEnviar($fp, 'AUTH LOGIN', [334]);
            smtpEnviar($fp, base64_encode($user), [334]);
            smtpEnviar($fp, base64_encode($password), [235]);
        }

        return [
            'fp' => $fp,
            'connectHost' => $canal['connectHost'],
            'peerName' => $canal['peerName'],
        ];
    } catch (Throwable $error) {
        @fclose($fp);
        throw $error;
    }
}

function smtpCerrar($fp): void
{
    try {
        @fwrite($fp, "QUIT\r\n");
        @fgets($fp, 512);
    } catch (Throwable $error) {
    }
    @fclose($fp);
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
$smtp = isset($data['smtp']) && is_array($data['smtp']) ? $data['smtp'] : [];

if ($accion === 'ping') {
    try {
        $conexion = smtpConectar($smtp);
        smtpCerrar($conexion['fp']);
    } catch (Throwable $error) {
        responder(502, ['ok' => false, 'error' => $error->getMessage()]);
    }
    responder(200, [
        'ok' => true,
        'service' => 'globalcode-cpanel-mail',
        'smtp' => true,
        'connectedHost' => $conexion['connectHost'] ?? '',
        'peerName' => $conexion['peerName'] ?? '',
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

$dominio = 'localhost';
$posArroba = strpos($fromEmail, '@');
if ($posArroba !== false) {
    $dominio = substr($fromEmail, $posArroba + 1);
}
$dominio = preg_replace('/[^A-Za-z0-9.-]/', '', $dominio) ?? 'localhost';
if ($dominio === '') {
    $dominio = 'localhost';
}
$messageId = '<' . bin2hex(random_bytes(16)) . '@' . $dominio . '>';

$headers = [
    'Date: ' . date(DATE_RFC2822),
    'Message-ID: ' . $messageId,
    'From: ' . construirFromHeader($fromName, $fromEmail),
    'To: ' . $to,
    'Subject: ' . codificarCabecera($subject),
    'X-Mailer: GlobalCode-CPanel-Bridge',
];
if ($replyTo !== '') {
    $headers[] = 'Reply-To: ' . $replyTo;
}

if (count($adjuntos) === 0) {
    $headers[] = 'MIME-Version: 1.0';
    $headers[] = 'Content-Type: text/html; charset=UTF-8';
    $headers[] = 'Content-Transfer-Encoding: base64';
    $body = chunk_split(base64_encode($html), 76, "\r\n");
} else {
    $boundary = '=_GC_' . bin2hex(random_bytes(12));
    $headers[] = 'MIME-Version: 1.0';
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

$mensaje = implode("\r\n", $headers) . "\r\n\r\n" . $body;
if (substr($mensaje, -2) !== "\r\n") {
    $mensaje .= "\r\n";
}
$mensaje = preg_replace('/^\./m', '..', $mensaje) ?? $mensaje;

try {
    $conexion = smtpConectar($smtp);
    $fp = $conexion['fp'];

    try {
        smtpEnviar($fp, 'MAIL FROM:<' . $fromEmail . '>', [250]);
        smtpEnviar($fp, 'RCPT TO:<' . $to . '>', [250, 251]);
        smtpEnviar($fp, 'DATA', [354]);

        escribirTodo($fp, $mensaje . ".\r\n");
        smtpLeer($fp, [250]);
        smtpCerrar($fp);
    } catch (Throwable $error) {
        @fclose($fp);
        throw $error;
    }
} catch (Throwable $error) {
    error_log('[globalcode-cpanel-mail] Error SMTP: ' . $error->getMessage());
    responder(502, ['ok' => false, 'error' => $error->getMessage()]);
}

responder(200, ['ok' => true]);
