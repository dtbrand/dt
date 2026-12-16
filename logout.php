<?php
/**
 * logout.php — Universal Secure Session Logout Controller
 * Clears all active sessions and redirects safely
 */
require_once __DIR__ . '/config/session.php';
dt_session_start();

// Clear all session variables
$_SESSION = [];

if (ini_get("session.use_cookies")) {
    $params = session_get_cookie_params();
    setcookie(session_name(), '', time() - 42000,
        $params["path"], $params["domain"],
        $params["secure"], $params["httponly"]
    );
}

session_destroy();

$target = isset($_GET['type']) ? $_GET['type'] : '';
$customRedirect = isset($_GET['redirect']) ? trim((string)$_GET['redirect']) : '';

// Allow only safe same-origin relative path redirects (block external schemes, //protocol-relative, and CRLF)
$isSafeRelative = $customRedirect !== ''
    && strpos($customRedirect, '/') === 0
    && strpos($customRedirect, '//') !== 0
    && strpos($customRedirect, '\\') === false
    && !preg_match('/[\r\n]/', $customRedirect);

if ($isSafeRelative) {
    header("Location: " . $customRedirect);
} elseif ($target === 'admin' || (isset($_GET['admin']) && $_GET['admin'] == '1')) {
    header("Location: /admin/login/?logged_out=1");
} else {
    header("Location: /?logged_out=1");
}
exit;
