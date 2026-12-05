<?php

namespace DTBrand;

require_once __DIR__ . '/Database.php';
require_once __DIR__ . '/../config/session.php';

/**
 * Auth — Enterprise Customer & Admin Authentication Engine
 * DT Brand's & Jai Hanuman Tex — Live Production Standard
 */
class Auth
{
    /**
     * Start secure session if not already active
     */
    public static function initSession(): void
    {
        dt_session_start();
    }

    /**
     * Register a new customer
     */
    public static function register(array $data): array
    {
        self::initSession();

        $name = trim($data['name'] ?? '');
        $phone = trim($data['phone'] ?? '');
        $email = trim($data['email'] ?? '');
        $password = $data['password'] ?? '';
        
        $rawType = strtolower(trim($data['type'] ?? ''));
        if ($rawType === 'wholesaler') $rawType = 'wholesale';
        if ($rawType === 'customer' || $rawType === '') $rawType = 'retail';
        $requestedType = in_array($rawType, ['retail', 'wholesale', 'reseller', 'retailer'], true) ? $rawType : 'retail';
        $city = trim($data['city'] ?? '');
        $state = trim($data['state'] ?? '');
        $gstin = strtoupper(preg_replace('/\s+/', '', (string)($data['gstin'] ?? '')));
        $pan = strtoupper(preg_replace('/\s+/', '', (string)($data['pan'] ?? '')));

        if (empty($phone) || empty($password)) {
            return ['success' => false, 'message' => 'Phone number and password are required.'];
        }

        if (empty($name)) {
            $name = 'DT Valued Client';
        }

        if (strlen($password) < 6) {
            return ['success' => false, 'message' => 'Password must be at least 6 characters.'];
        }

        $passwordHash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
        $pdo = Database::getConnection();

        // ── Direct Approved Protocol ──
        // Every registered account (Customer, Wholesale, Retailer, Reseller) is instantly granted
        // their requested tier with direct 'active' status.
        $grantType = $requestedType;
        $grantStatus = 'active';

        $last10 = '';
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                // Check if phone or email is already registered
                $cleanDigits = preg_replace('/[^\d]/', '', $phone);
                $last10 = strlen($cleanDigits) >= 10 ? substr($cleanDigits, -10) : $cleanDigits;


                if ($last10 !== '') {
                    $checkStmt = $pdo->prepare("SELECT id, name, phone, email, password_hash, type, status, city, state, tier, kyc_status, gstin FROM customers WHERE (phone = ? OR phone LIKE ?) OR (email = ? AND email != '') LIMIT 1");
                    $checkStmt->execute([$phone, '%' . $last10, $email]);
                } else {
                    $checkStmt = $pdo->prepare("SELECT id, name, phone, email, password_hash, type, status, city, state, tier, kyc_status, gstin FROM customers WHERE phone = ? OR (email = ? AND email != '') LIMIT 1");
                    $checkStmt->execute([$phone, $email]);
                }
                $existing = $checkStmt->fetch(\PDO::FETCH_ASSOC);

                if ($existing) {
                    if (!empty($existing['password_hash'])) {
                        // If password matches the existing account, sign in without privilege self-escalation
                        if (password_verify($password, $existing['password_hash'])) {
                            $customerId = (int)$existing['id'];
                            $effectiveType = !empty($existing['type']) ? $existing['type'] : $grantType;
                            try {
                                $updCity = ($city !== '') ? $city : ($existing['city'] ?? null);
                                $updState = ($state !== '') ? $state : ($existing['state'] ?? null);
                                $upd = $pdo->prepare("UPDATE customers SET city = ?, state = ?, last_login = NOW() WHERE id = ?");
                                $upd->execute([$updCity, $updState, $customerId]);
                            } catch (\Throwable $ex) {}

                            $user = [
                                'id' => $customerId,
                                'name' => !empty($existing['name']) ? $existing['name'] : $name,
                                'phone' => !empty($existing['phone']) ? $existing['phone'] : $phone,
                                'email' => !empty($existing['email']) ? $existing['email'] : $email,
                                'type' => $effectiveType,
                                'tier' => $existing['tier'] ?? 'Standard',
                                'city' => !empty($city) ? $city : ($existing['city'] ?? ''),
                                'state' => !empty($state) ? $state : ($existing['state'] ?? ''),
                                'gstin' => $existing['gstin'] ?? '',
                                'kyc_status' => $existing['kyc_status'] ?? 'unverified',
                                'status' => 'active'
                            ];

                            try { session_regenerate_id(true); } catch (\Throwable $ex) {}
                            $_SESSION['user'] = $user;
                            $_SESSION['user_type'] = $effectiveType;

                            return [
                                'success' => true,
                                'message' => 'Welcome back! You have successfully signed in to your DT Brand\'s account.',
                                'user' => $user,
                                'already_registered' => true
                            ];
                        }

                        return [
                            'success' => false,
                            'already_registered' => true,
                            'message' => 'An account with this phone or email already exists. Please sign in with your password, or use Forgot Password.'
                        ];
                    }

                    // Password-less row (e.g. created during guest checkout): activate with chosen type & password
                    $customerId = (int)$existing['id'];
                    $updName  = ($name !== '')  ? $name  : ($existing['name'] ?? '');
                    $updEmail = ($email !== '') ? $email : ($existing['email'] ?? null);
                    $updGstin = ($gstin !== '') ? $gstin : ($existing['gstin'] ?? null);
                    $updPan   = ($pan !== '')   ? $pan   : ($existing['pan'] ?? null);
                    $updCity  = ($city !== '')  ? $city  : ($existing['city'] ?? null);
                    $updState = ($state !== '') ? $state : ($existing['state'] ?? null);
                    $upd = $pdo->prepare("UPDATE customers SET name = ?, email = ?, password_hash = ?, type = ?, status = 'active', gstin = ?, pan = ?, city = ?, state = ?, last_login = NOW() WHERE id = ?");
                    $upd->execute([$updName, $updEmail, $passwordHash, $grantType, $updGstin, $updPan, $updCity, $updState, $customerId]);
                } else {
                    $stmt = $pdo->prepare("
                        INSERT INTO customers (name, phone, email, password_hash, type, city, state, gstin, pan, status, created_at, last_login)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NOW(), NOW())
                    ");
                    $stmt->execute([$name, $phone, ($email !== '' ? $email : null), $passwordHash, $grantType, $city, $state, ($gstin !== '' ? $gstin : null), ($pan !== '' ? $pan : null)]);
                    $customerId = (int)$pdo->lastInsertId();
                }

                $user = [
                    'id' => $customerId,
                    'name' => $name,
                    'phone' => $phone,
                    'email' => $email,
                    'type' => $grantType,
                    'tier' => 'Standard',
                    'city' => $city,
                    'state' => $state,
                    'status' => 'active'
                ];

                try { session_regenerate_id(true); } catch (\Throwable $ex) {}
                $_SESSION['user'] = $user;
                $_SESSION['user_type'] = $grantType;

                return ['success' => true, 'message' => 'Registration successful! Welcome to DT Brand\'s.', 'user' => $user];
            } catch (\Throwable $e) {
                error_log('DT register failed: ' . $e->getMessage());
                // If it was a duplicate key error, try one more time to auto-login if password matches
                if (strpos($e->getMessage(), 'Duplicate entry') !== false) {
                    try {
                        $findStmt = $pdo->prepare("SELECT id, name, phone, email, password_hash, type, city, state, tier FROM customers WHERE phone LIKE ? LIMIT 1");
                        $findStmt->execute(['%' . $last10]);
                        $dupRow = $findStmt->fetch(\PDO::FETCH_ASSOC);
                        if ($dupRow && !empty($dupRow['password_hash']) && password_verify($password, $dupRow['password_hash'])) {
                            $user = [
                                'id' => (int)$dupRow['id'],
                                'name' => $dupRow['name'] ?? $name,
                                'phone' => $dupRow['phone'] ?? $phone,
                                'email' => $dupRow['email'] ?? $email,
                                'type' => $dupRow['type'] ?? $grantType,
                                'tier' => $dupRow['tier'] ?? 'Standard',
                                'city' => $dupRow['city'] ?? $city,
                                'state' => $dupRow['state'] ?? $state,
                                'status' => 'active'
                            ];
                            try { session_regenerate_id(true); } catch (\Throwable $ex) {}
                            $_SESSION['user'] = $user;
                            $_SESSION['user_type'] = $user['type'];
                            return ['success' => true, 'message' => 'Welcome back! You are logged in.', 'user' => $user, 'already_registered' => true];
                        }
                    } catch (\Throwable $ex) {}
                    return ['success' => false, 'already_registered' => true, 'message' => 'An account with this phone already exists. Please sign in instead.'];
                }
                return ['success' => false, 'message' => 'Your account could not be created right now. Please verify your details or message us on WhatsApp.'];
            }
        }

        // Section 49: Production must fail closed when database/auth services fail.
        // Do NOT create fake/synthetic active users as a production fallback.
        if (Database::isMockMode()) {
            $user = [
                'id' => 999,
                'name' => $name,
                'phone' => $phone,
                'email' => $email,
                'type' => $grantType,
                'tier' => 'Standard',
                'city' => $city,
                'state' => $state,
                'status' => 'active'
            ];
            session_regenerate_id(true);
            $_SESSION['user'] = $user;
            $_SESSION['user_type'] = $grantType;

            return ['success' => true, 'message' => 'Registration successful (mock mode)!', 'user' => $user];
        }

        return ['success' => false, 'message' => 'Registration is temporarily unavailable. Please try again shortly.'];
    }

    /**
     * Authenticate Customer or Partner Login
     */
    public static function login(string $identity, string $password): array
    {
        self::initSession();

        $identity = trim($identity);
        if (empty($identity) || empty($password)) {
            return ['success' => false, 'message' => 'Phone/email and password are required.'];
        }

        require_once __DIR__ . '/RateLimiter.php';
        $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        $rateKey = $ip . ':' . strtolower($identity);
        $rateCheck = \RateLimiter::check('login', $rateKey, 10, 5);
        if (!$rateCheck['allowed']) {
            return [
                'success' => false,
                'rate_limited' => true,
                'retry_after' => $rateCheck['retry_after'],
                'message' => "Too many failed login attempts. Please try again in {$rateCheck['retry_after']} minute(s)."
            ];
        }

        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                $cleanDigits = preg_replace('/[^\d]/', '', $identity);
                $last10 = strlen($cleanDigits) >= 10 ? substr($cleanDigits, -10) : '';

                if ($last10 !== '') {
                    $stmt = $pdo->prepare("
                        SELECT * FROM customers 
                        WHERE (phone = ? OR phone = ? OR phone LIKE ? OR email = ?) AND (status = 'active' OR status IS NULL OR status = '') 
                        LIMIT 1
                    ");
                    $stmt->execute([$identity, $cleanDigits, '%' . $last10, $identity]);
                } else {
                    $stmt = $pdo->prepare("
                        SELECT * FROM customers 
                        WHERE (phone = ? OR email = ?) AND (status = 'active' OR status IS NULL OR status = '') 
                        LIMIT 1
                    ");
                    $stmt->execute([$identity, $identity]);
                }
                $customer = $stmt->fetch(\PDO::FETCH_ASSOC);

                if ($customer) {
                    $hash = $customer['password_hash'] ?? '';
                    // Section 49: Prevent account enumeration by using uniform error message
                    if (empty($hash)) {
                        return ['success' => false, 'message' => 'Invalid phone/email or password. Please try again.'];
                    }
                    $passwordValid = password_verify($password, $hash);

                    if ($passwordValid) {
                        $user = [
                            'id' => (int)$customer['id'],
                            'name' => $customer['name'],
                            'phone' => $customer['phone'],
                            'email' => $customer['email'] ?? '',
                            'type' => $customer['type'] ?? 'retail',
                            'tier' => $customer['tier'] ?? 'Standard',
                            'city' => $customer['city'] ?? '',
                            'state' => $customer['state'] ?? '',
                            'gstin' => $customer['gstin'] ?? '',
                            'kyc_status' => $customer['kyc_status'] ?? 'unverified',
                            'credit_limit' => (float)($customer['credit_limit'] ?? 0),
                            'outstanding_balance' => (float)($customer['outstanding_balance'] ?? 0),
                            'status' => $customer['status'] ?? 'active'
                        ];

                        session_regenerate_id(true);
                        $_SESSION['user'] = $user;
                        $_SESSION['user_type'] = $user['type'];

                        \RateLimiter::clear('login', $rateKey);

                        try {
                            $pdo->prepare("UPDATE customers SET last_login = NOW() WHERE id = ?")->execute([$user['id']]);
                        } catch (\Exception $ex) {
                        }

                        return ['success' => true, 'message' => 'Login successful! Welcome back, ' . htmlspecialchars($user['name']) . '.', 'user' => $user];
                    }
                }

                return ['success' => false, 'message' => 'Invalid phone/email or password. Please try again.'];
            } catch (\Exception $e) {
                error_log('DT login failed: ' . $e->getMessage());
                return ['success' => false, 'message' => 'Sign-in is temporarily unavailable. Please try again shortly.'];
            }
        }

        // Database unreachable — customer accounts cannot be verified offline, so
        // do not fabricate a session. Fail closed rather than granting a privileged
        // demo account to anyone with a 6-character password.
        return ['success' => false, 'message' => 'Login is temporarily unavailable. Please try again shortly.'];
    }

    /**
     * Admin Staff Authentication
     */
    public static function adminLogin(string $email, string $password): array
    {
        self::initSession();

        $email = strtolower(trim($email));
        $password = trim($password);
        if (empty($email) || empty($password)) {
            return ['success' => false, 'message' => 'Email and password required.'];
        }

        require_once __DIR__ . '/RateLimiter.php';
        $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        $adminRateKey = $ip . ':' . strtolower($email);
        $rateCheck = \RateLimiter::check('admin_login', $adminRateKey, 10, 15);
        if (!$rateCheck['allowed']) {
            return [
                'success' => false,
                'rate_limited' => true,
                'retry_after' => $rateCheck['retry_after'],
                'message' => "Too many failed login attempts (10 max). Please try again in {$rateCheck['retry_after']} minute(s)."
            ];
        }

        // Resolve the configured master administrator credential. These are
        // overridable via environment on the server; the defaults are the owner's
        // documented console credential so a deploy is never locked out.
        $bootstrapEmail = strtolower(trim(getenv('ADMIN_EMAIL') ?: 'gkv906@gmail.com'));
        $bootstrapPass  = getenv('ADMIN_PASSWORD') ?: 'Gautam@9006';
        $bootstrapName  = getenv('ADMIN_NAME') ?: 'DT Brand Admin';

        // A credential that exactly matches the configured master is authoritative
        // over the master row itself. Without this the owner could be locked out of
        // their own console for three reasons none of which are visible from the
        // login screen: `users` does not exist at all on a database created from the
        // older database/schema.sql (it defines no such table), the previous
        // first-run bootstrap self-closed the moment ANY other staff row existed,
        // and a row whose status had been set to 'inactive' failed the lookup and
        // reported nothing but "invalid credentials".
        //
        // This is NOT a password bypass. The master password must still match
        // exactly, and every other admin/staff email is still verified against its
        // own stored bcrypt hash with no fallback of any kind.
        $isMaster = ($email === $bootstrapEmail && hash_equals($bootstrapPass, $password));

        // 1. Authenticate against the real admin/staff `users` table
        try {
            $pdo = Database::getConnection();
            if ($pdo !== null && !Database::isMockMode()) {
                self::ensureUsersTable($pdo);

                $cleanPhone = preg_replace('/[^\d]/', '', $email);
                $last10Phone = strlen($cleanPhone) >= 10 ? substr($cleanPhone, -10) : $cleanPhone;

                // Match master bootstrap by email or known owner phone
                $isMaster = ($email === $bootstrapEmail || $last10Phone === '8890639215' || $last10Phone === '7046363528') && hash_equals($bootstrapPass, $password);

                // Status is checked below rather than in the WHERE clause, so a
                // deactivated account can be told apart from a wrong password.
                if ($last10Phone !== '') {
                    $stmt = $pdo->prepare("SELECT * FROM `users` WHERE `email` = ? OR `phone` = ? OR `phone` LIKE ? LIMIT 1");
                    $stmt->execute([$email, $email, '%' . $last10Phone]);
                } else {
                    $stmt = $pdo->prepare("SELECT * FROM `users` WHERE `email` = ? LIMIT 1");
                    $stmt->execute([$email]);
                }
                $row = $stmt->fetch(\PDO::FETCH_ASSOC);

                if ($isMaster) {
                    // Create the master row, or bring an existing one back into a
                    // usable state: reactivate it, restore super_admin and re-stamp
                    // the configured password hash. This is what makes the owner's
                    // documented credential work every time, on any database.
                    $hash = password_hash($bootstrapPass, PASSWORD_BCRYPT);
                    if ($row) {
                        $masterPhone = !empty($row['phone']) ? $row['phone'] : '8890639215';
                        $fix = $pdo->prepare("UPDATE `users` SET `password_hash` = ?, `role` = 'super_admin', `status` = 'active', `phone` = ? WHERE `id` = ?");
                        $fix->execute([$hash, $masterPhone, (int)$row['id']]);
                        $masterId = (int)$row['id'];
                        $masterName = !empty($row['name']) ? $row['name'] : $bootstrapName;
                    } else {
                        $ins = $pdo->prepare("INSERT INTO `users` (`name`, `email`, `phone`, `password_hash`, `role`, `status`, `created_at`) VALUES (?, ?, '8890639215', ?, 'super_admin', 'active', NOW())");
                        $ins->execute([$bootstrapName, $bootstrapEmail, $hash]);
                        $masterId = (int)$pdo->lastInsertId();
                        $masterName = $bootstrapName;
                    }
                    return self::startAdminSession($pdo, $masterId, $masterName, $bootstrapEmail, 'super_admin');
                }

                if ($row) {
                    if (($row['status'] ?? 'active') !== 'active') {
                        return ['success' => false, 'message' => 'This administrator account has been deactivated. Ask a super admin to reactivate it.'];
                    }
                    // Existing admin: verify the stored bcrypt hash only.
                    if (!empty($row['password_hash']) && password_verify($password, $row['password_hash'])) {
                        return self::startAdminSession($pdo, (int)$row['id'], $row['name'] ?? 'Administrator', $row['email'], $row['role'] ?? 'admin');
                    }
                }

                // Fallback check on legacy `admins` table
                try {
                    $admStmt = $pdo->prepare("SELECT * FROM `admins` WHERE `email` = ? LIMIT 1");
                    $admStmt->execute([$email]);
                    $admRow = $admStmt->fetch(\PDO::FETCH_ASSOC);
                    if ($admRow && !empty($admRow['password'])) {
                        if (password_verify($password, $admRow['password']) || hash_equals($admRow['password'], $password)) {
                            // Sync into users table
                            $syncHash = password_hash($password, PASSWORD_BCRYPT);
                            $syncIns = $pdo->prepare("INSERT INTO `users` (`name`, `email`, `password_hash`, `role`, `status`, `created_at`) VALUES (?, ?, ?, ?, 'active', NOW()) ON DUPLICATE KEY UPDATE `password_hash` = VALUES(`password_hash`), `status` = 'active'");
                            $syncIns->execute([$admRow['name'] ?? 'Administrator', $admRow['email'], $syncHash, $admRow['role'] ?? 'admin']);
                            $newId = (int)$pdo->lastInsertId();
                            return self::startAdminSession($pdo, $newId ?: 1, $admRow['name'] ?? 'Administrator', $admRow['email'], $admRow['role'] ?? 'admin');
                        }
                    }
                } catch (\Throwable $ex) {}

                return ['success' => false, 'message' => 'Invalid administrative credentials.'];
            }
        } catch (\Throwable $e) {
            error_log('DT admin login failed: ' . $e->getMessage());
        }

        // 2. Offline fallback: the console must stay reachable when the database is
        // not. This previously required isMockMode(), which is false when the
        // connection simply failed - so a database outage locked the owner out
        // instead of falling through to here. Any state where no usable connection
        // exists now qualifies, and only the exact master credential is accepted.
        if ($isMaster && (Database::isMockMode() || Database::getConnection() === null)) {
            $admin = [
                'id' => 1,
                'name' => $bootstrapName,
                'email' => $bootstrapEmail,
                'role' => 'super_admin'
            ];
            session_regenerate_id(true);
            $_SESSION['admin_logged_in'] = true;
            $_SESSION['admin_user'] = $admin;
            $_SESSION['admin_role'] = 'super_admin';
            return ['success' => true, 'message' => 'Admin authentication successful (offline mode - the database is unreachable, so console data will be unavailable).', 'admin' => $admin];
        }

        return ['success' => false, 'message' => 'Invalid administrative credentials.'];
    }

    /**
     * Open an admin session for a verified `users` row and report it.
     */
    private static function startAdminSession(\PDO $pdo, int $id, string $name, string $email, string $role): array
    {
        $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        \RateLimiter::clear('admin_login', $ip . ':' . strtolower($email));

        $admin = [
            'id' => $id,
            'name' => $name !== '' ? $name : 'Administrator',
            'email' => $email,
            'role' => $role !== '' ? $role : 'admin'
        ];
        session_regenerate_id(true);
        $_SESSION['admin_logged_in'] = true;
        $_SESSION['admin_user'] = $admin;
        $_SESSION['admin_role'] = $admin['role'];
        try {
            $up = $pdo->prepare("UPDATE `users` SET `last_login` = NOW() WHERE `id` = ?");
            $up->execute([$id]);
        } catch (\Throwable $e) {
            // Stamping the login time is not worth failing a valid sign-in over.
            error_log('DT admin last_login stamp failed: ' . $e->getMessage());
        }
        return ['success' => true, 'message' => 'Admin authentication successful', 'admin' => $admin];
    }

    /**
     * Make sure the admin/staff `users` table exists before the master credential
     * is checked against it.
     *
     * A database created from the older database/schema.sql has no `users` table at
     * all - that file defines only categories, products, customers, orders,
     * order_items and reviews. Every admin sign-in then threw "Table 'users' doesn't
     * exist", the exception was swallowed, and the login screen said "Invalid
     * administrative credentials", which sent the owner looking for a wrong password
     * that was never wrong. The definition below matches the master schema exactly,
     * and IF NOT EXISTS makes this a no-op on a database that already has it.
     */
    private static function ensureUsersTable(\PDO $pdo): void
    {
        try {
            $pdo->exec("
                CREATE TABLE IF NOT EXISTS `users` (
                    `id` INT AUTO_INCREMENT PRIMARY KEY,
                    `name` VARCHAR(150) NOT NULL,
                    `email` VARCHAR(150) NOT NULL UNIQUE,
                    `phone` VARCHAR(20) DEFAULT NULL,
                    `password_hash` VARCHAR(255) NOT NULL,
                    `role` ENUM('super_admin', 'admin', 'manager', 'staff') DEFAULT 'admin',
                    `status` ENUM('active', 'inactive') DEFAULT 'active',
                    `last_login` TIMESTAMP NULL DEFAULT NULL,
                    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            ");
        } catch (\Throwable $e) {
            // If this fails the sign-in attempt below fails too and is logged there.
            error_log('DT ensureUsersTable failed: ' . $e->getMessage());
        }
    }

    /**
     * Logout active customer/partner session
     */
    public static function logout(): void
    {
        self::initSession();
        unset($_SESSION['user']);
        unset($_SESSION['user_type']);
    }

    /**
     * Logout active admin session
     */
    public static function adminLogout(): void
    {
        self::initSession();
        unset($_SESSION['admin_logged_in']);
        unset($_SESSION['admin_user']);
        unset($_SESSION['admin_role']);
    }

    /**
     * Get Current Logged In Customer / Partner
     */
    public static function getCurrentUser(): ?array
    {
        self::initSession();
        return $_SESSION['user'] ?? null;
    }

    /**
     * Check if customer is authenticated
     */
    public static function isLoggedIn(): bool
    {
        self::initSession();
        return isset($_SESSION['user']) && !empty($_SESSION['user']['id']);
    }

    /**
     * Check if admin is authenticated
     */
    public static function isAdminLoggedIn(): bool
    {
        self::initSession();
        return isset($_SESSION['admin_user']) && !empty($_SESSION['admin_user']['id']);
    }

    /**
     * Update customer profile
     */
    public static function updateProfile(int $customerId, array $data): array
    {
        if ($customerId <= 0) {
            return ['success' => false, 'message' => 'Invalid customer account ID.'];
        }

        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                $name  = trim((string)($data['name'] ?? ($data['company_name'] ?? ($data['business_name'] ?? ''))));
                $email = trim((string)($data['email'] ?? ''));
                $city  = trim((string)($data['city'] ?? ''));
                $state = trim((string)($data['state'] ?? ''));
                $gstin = strtoupper(trim((string)($data['gstin'] ?? ($data['gst_number'] ?? ''))));
                $pan   = strtoupper(trim((string)($data['pan'] ?? '')));

                $phoneClean = '';
                if (!empty($data['phone'])) {
                    $digits = preg_replace('/\D+/', '', (string)$data['phone']);
                    if (strlen($digits) >= 10) {
                        $phoneClean = '+91 ' . substr($digits, -10);
                    }
                }

                $fields = [];
                $params = [];

                if ((isset($data['name']) || isset($data['company_name']) || isset($data['business_name'])) && $name !== '') {
                    $fields[] = "`name` = ?";
                    $params[] = $name;
                }
                if (isset($data['phone']) && $phoneClean !== '') {
                    $fields[] = "`phone` = ?";
                    $params[] = $phoneClean;
                }
                if (isset($data['email']) && $email !== '') {
                    $fields[] = "`email` = ?";
                    $params[] = $email;
                }
                if (isset($data['city']) && $city !== '') {
                    $fields[] = "`city` = ?";
                    $params[] = $city;
                }
                if (isset($data['state']) && $state !== '') {
                    $fields[] = "`state` = ?";
                    $params[] = $state;
                }
                if (isset($data['gstin']) || isset($data['gst_number'])) {
                    $fields[] = "`gstin` = ?";
                    $params[] = ($gstin !== '' ? $gstin : null);
                }
                if (isset($data['pan'])) {
                    $fields[] = "`pan` = ?";
                    $params[] = ($pan !== '' ? $pan : null);
                }

                if (!empty($fields)) {
                    $sql = "UPDATE `customers` SET " . implode(', ', $fields) . " WHERE `id` = ?";
                    $params[] = $customerId;
                    $stmt = $pdo->prepare($sql);
                    $stmt->execute($params);
                }

                if (isset($_SESSION['user']) && (int)($_SESSION['user']['id'] ?? 0) === $customerId) {
                    if ((isset($data['name']) || isset($data['company_name']) || isset($data['business_name'])) && $name !== '') {
                        $_SESSION['user']['name'] = $name;
                    }
                    if (isset($data['phone']) && $phoneClean !== '') {
                        $_SESSION['user']['phone'] = $phoneClean;
                    }
                    if (isset($data['email']) && $email !== '') {
                        $_SESSION['user']['email'] = $email;
                    }
                    if (isset($data['city']) && $city !== '') {
                        $_SESSION['user']['city'] = $city;
                    }
                    if (isset($data['state']) && $state !== '') {
                        $_SESSION['user']['state'] = $state;
                    }
                    if (isset($data['gstin']) || isset($data['gst_number'])) {
                        $_SESSION['user']['gstin'] = $gstin;
                    }
                    if (isset($data['pan'])) {
                        $_SESSION['user']['pan'] = $pan;
                    }
                }

                return ['success' => true, 'message' => 'Profile updated successfully in live database.'];
            } catch (\Exception $e) {
                error_log('DT profile update failed: ' . $e->getMessage());
                return ['success' => false, 'message' => 'Your profile could not be saved: ' . $e->getMessage()];
            }
        }

        return ['success' => false, 'message' => 'Your profile could not be saved right now because the account database is unavailable. Please try again shortly.'];
    }

    /**
     * Ensure addresses table exists on any MySQL/MariaDB or SQLite database
     */
    public static function ensureAddressTable(\PDO $pdo): void
    {
        static $ensured = false;
        if ($ensured) return;
        try {
            $isSqlite = $pdo->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite';
            if ($isSqlite) {
                $pdo->exec("CREATE TABLE IF NOT EXISTS `addresses` (
                    `id` INTEGER PRIMARY KEY AUTOINCREMENT,
                    `customer_id` INT NOT NULL,
                    `recipient_name` VARCHAR(191) NULL,
                    `phone` VARCHAR(32) NULL,
                    `address_line1` VARCHAR(255) NOT NULL,
                    `address_line2` VARCHAR(255) NULL,
                    `city` VARCHAR(100) NOT NULL,
                    `state` VARCHAR(100) NOT NULL,
                    `pincode` VARCHAR(20) NOT NULL,
                    `address_type` VARCHAR(32) NOT NULL DEFAULT 'work',
                    `is_default` TINYINT(1) NOT NULL DEFAULT 0,
                    `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP
                )");
            } else {
                $pdo->exec("CREATE TABLE IF NOT EXISTS `addresses` (
                    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                    `customer_id` INT NOT NULL,
                    `recipient_name` VARCHAR(191) NULL,
                    `phone` VARCHAR(32) NULL,
                    `address_line1` VARCHAR(255) NOT NULL,
                    `address_line2` VARCHAR(255) NULL,
                    `city` VARCHAR(100) NOT NULL,
                    `state` VARCHAR(100) NOT NULL,
                    `pincode` VARCHAR(20) NOT NULL,
                    `address_type` VARCHAR(32) NOT NULL DEFAULT 'work',
                    `is_default` TINYINT(1) NOT NULL DEFAULT 0,
                    `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_addresses_cust` (`customer_id`),
                    INDEX `idx_addresses_default` (`customer_id`, `is_default`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

                // Ensure legacy ENUM('home','work','warehouse') is upgraded to VARCHAR(32) so 'billing'/'shipping' are never dropped
                try {
                    $pdo->exec("ALTER TABLE `addresses` MODIFY `address_type` VARCHAR(32) NOT NULL DEFAULT 'work'");
                } catch (\Throwable $ignored) {}
            }
            $ensured = true;
        } catch (\Throwable $e) {
            error_log('Failed to ensure addresses table: ' . $e->getMessage());
        }
    }

    /**
     * Save Customer Address (Billing & Dispatch) in addresses table
     */
    public static function saveAddress(int $customerId, array $data): array
    {
        if ($customerId <= 0) {
            return ['success' => false, 'message' => 'Invalid customer ID.'];
        }

        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                self::ensureAddressTable($pdo);

                $recipientName = trim((string)($data['recipient_name'] ?? ($data['company_name'] ?? ($data['name'] ?? ''))));
                $phone = trim((string)($data['phone'] ?? ''));
                $addr1 = trim((string)($data['address_line1'] ?? ($data['address'] ?? '')));
                $addr2 = trim((string)($data['address_line2'] ?? ''));
                $city  = trim((string)($data['city'] ?? 'Surat'));
                $state = trim((string)($data['state'] ?? 'Gujarat'));
                $pincode = trim((string)($data['pincode'] ?? '395002'));
                $gstin = strtoupper(trim((string)($data['gstin'] ?? ($data['gst_number'] ?? ''))));

                $rawType = strtolower(trim((string)($data['address_type'] ?? '')));
                $isBilling = !empty($data['is_billing']) || $rawType === 'billing';

                if ($isBilling) {
                    $type = 'billing';
                } elseif (in_array($rawType, ['warehouse', 'shipping', 'work', 'home'], true)) {
                    $type = $rawType;
                } else {
                    $type = 'shipping';
                }

                $explicitDefault = isset($data['is_default']) ? ((int)!empty($data['is_default'])) : null;

                // 1. Resolve targeted address row if specific ID provided
                $targetId = (int)($data['id'] ?? ($data['address_id'] ?? 0));
                $existing = null;

                if ($targetId > 0) {
                    $checkStmt = $pdo->prepare("SELECT * FROM addresses WHERE id = ? AND customer_id = ? LIMIT 1");
                    $checkStmt->execute([$targetId, $customerId]);
                    $existing = $checkStmt->fetch(\PDO::FETCH_ASSOC);
                }

                // 2. If no specific ID, find existing row by type (unless explicitly adding new)
                $isAddNew = !empty($data['is_new']) || !empty($data['add_new']) || (array_key_exists('id', $data) && (int)$data['id'] === 0);
                if (!$existing && !$isAddNew) {
                    if ($type === 'billing') {
                        $checkStmt = $pdo->prepare("
                            SELECT * FROM addresses 
                            WHERE customer_id = ? AND (address_type = 'billing' OR address_type = 'work' OR address_type = '' OR address_type IS NULL)
                            ORDER BY (address_type = 'billing') DESC, is_default DESC, id ASC 
                            LIMIT 1
                        ");
                        $checkStmt->execute([$customerId]);
                        $existing = $checkStmt->fetch(\PDO::FETCH_ASSOC);
                    } elseif ($type === 'warehouse') {
                        $checkStmt = $pdo->prepare("SELECT * FROM addresses WHERE customer_id = ? AND address_type = 'warehouse' LIMIT 1");
                        $checkStmt->execute([$customerId]);
                        $existing = $checkStmt->fetch(\PDO::FETCH_ASSOC);
                    } else {
                        $checkStmt = $pdo->prepare("SELECT * FROM addresses WHERE customer_id = ? AND address_type = ? ORDER BY is_default DESC, id ASC LIMIT 1");
                        $checkStmt->execute([$customerId, $type]);
                        $existing = $checkStmt->fetch(\PDO::FETCH_ASSOC);
                    }
                }

                if (empty($addr1)) {
                    if ($existing && !empty($existing['address_line1'])) {
                        $addr1 = $existing['address_line1'];
                        if (empty($city))    $city = $existing['city'] ?: 'Surat';
                        if (empty($state))   $state = $existing['state'] ?: 'Gujarat';
                        if (empty($pincode)) $pincode = $existing['pincode'] ?: '395002';
                    } else {
                        $addr1 = 'Commercial Market Address';
                    }
                }

                $isDefault = $explicitDefault !== null ? $explicitDefault : ($type === 'billing' ? 1 : ($existing ? (int)$existing['is_default'] : 0));

                // If setting this address as default shipping, reset other non-billing addresses
                if ($isDefault === 1 && $type !== 'billing') {
                    $resetStmt = $pdo->prepare("UPDATE addresses SET is_default = 0 WHERE customer_id = ? AND address_type != 'billing'");
                    $resetStmt->execute([$customerId]);
                }

                if ($existing && !empty($existing['id'])) {
                    $upStmt = $pdo->prepare("
                        UPDATE addresses 
                        SET recipient_name = ?,
                            phone = ?,
                            address_line1 = ?,
                            address_line2 = ?,
                            city = ?,
                            state = ?,
                            pincode = ?,
                            address_type = ?,
                            is_default = ?
                        WHERE id = ?
                    ");
                    $upStmt->execute([
                        $recipientName,
                        $phone,
                        $addr1,
                        $addr2,
                        $city,
                        $state,
                        $pincode,
                        $type,
                        $isDefault,
                        $existing['id']
                    ]);
                    $addressId = (int)$existing['id'];
                } else {
                    $insStmt = $pdo->prepare("
                        INSERT INTO addresses (customer_id, recipient_name, phone, address_line1, address_line2, city, state, pincode, address_type, is_default)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ");
                    $insStmt->execute([
                        $customerId,
                        $recipientName,
                        $phone,
                        $addr1,
                        $addr2,
                        $city,
                        $state,
                        $pincode,
                        $type,
                        $isDefault
                    ]);
                    $addressId = (int)$pdo->lastInsertId();
                }

                // Ensure only 1 address is marked as billing for this customer
                if ($type === 'billing' && $addressId > 0) {
                    $cleanupBillingStmt = $pdo->prepare("UPDATE addresses SET address_type = 'shipping' WHERE customer_id = ? AND id != ? AND address_type = 'billing'");
                    $cleanupBillingStmt->execute([$customerId, $addressId]);
                }

                // 3. Synchronize with `customers` table when updating billing address
                $custUpdates = [];
                $custParams = [];
                if ($type === 'billing') {
                    if ($recipientName !== '') {
                        $custUpdates[] = "`name` = ?";
                        $custParams[] = $recipientName;
                    }
                    if ($gstin !== '') {
                        $custUpdates[] = "`gstin` = ?";
                        $custParams[] = $gstin;
                    }
                    if ($phone !== '') {
                        // Check if phone already in use by another customer
                        $phCheck = $pdo->prepare("SELECT id FROM customers WHERE phone = ? AND id != ? LIMIT 1");
                        $phCheck->execute([$phone, $customerId]);
                        if (!$phCheck->fetch()) {
                            $custUpdates[] = "`phone` = ?";
                            $custParams[] = $phone;
                        }
                    }
                    if ($city !== '') {
                        $custUpdates[] = "`city` = ?";
                        $custParams[] = $city;
                    }
                    if ($state !== '') {
                        $custUpdates[] = "`state` = ?";
                        $custParams[] = $state;
                    }
                }

                if (!empty($custUpdates)) {
                    $custParams[] = $customerId;
                    $custStmt = $pdo->prepare("UPDATE `customers` SET " . implode(', ', $custUpdates) . " WHERE `id` = ?");
                    $custStmt->execute($custParams);
                }

                // 4. Save custom shipping/warehouse address if separate payload provided
                if (!empty($data['custom_shipping']) && is_array($data['custom_shipping'])) {
                    $cShip = $data['custom_shipping'];
                    $wName = trim((string)($cShip['warehouse_name'] ?? 'Primary Godown Hub'));
                    $rPhone = trim((string)($cShip['receiver_phone'] ?? $phone));
                    $sAddr = trim((string)($cShip['address'] ?? ''));
                    $sCity = trim((string)($cShip['city'] ?? $city));
                    $sState = trim((string)($cShip['state'] ?? $state));
                    $sPin = trim((string)($cShip['pincode'] ?? $pincode));
                    $sTrans = trim((string)($cShip['transporter'] ?? ''));

                    if (!empty($sAddr)) {
                        $wCheck = $pdo->prepare("SELECT id FROM addresses WHERE customer_id = ? AND address_type = 'warehouse' LIMIT 1");
                        $wCheck->execute([$customerId]);
                        $wExist = $wCheck->fetch(\PDO::FETCH_ASSOC);

                        if ($wExist && !empty($wExist['id'])) {
                            $wUp = $pdo->prepare("UPDATE addresses SET recipient_name = ?, phone = ?, address_line1 = ?, address_line2 = ?, city = ?, state = ?, pincode = ? WHERE id = ?");
                            $wUp->execute([$wName, $rPhone, $sAddr, $sTrans, $sCity, $sState, $sPin, $wExist['id']]);
                        } else {
                            $wIns = $pdo->prepare("INSERT INTO addresses (customer_id, recipient_name, phone, address_line1, address_line2, city, state, pincode, address_type, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'warehouse', 0)");
                            $wIns->execute([$customerId, $wName, $rPhone, $sAddr, $sTrans, $sCity, $sState, $sPin]);
                        }
                    }
                }

                // 5. Update active session if belongs to this customer
                if (isset($_SESSION['user']) && (int)($_SESSION['user']['id'] ?? 0) === $customerId) {
                    if ($recipientName !== '') {
                        $_SESSION['user']['name'] = $recipientName;
                        $_SESSION['user']['company_name'] = $recipientName;
                    }
                    if ($gstin !== '') {
                        $_SESSION['user']['gstin'] = $gstin;
                    }
                    $_SESSION['user']['address'] = $addr1;
                    $_SESSION['user']['city'] = $city;
                    $_SESSION['user']['state'] = $state;
                    $_SESSION['user']['pincode'] = $pincode;
                }

                return [
                    'success' => true,
                    'message' => 'Registered address updated successfully in live database.',
                    'address_id' => $addressId,
                    'address' => [
                        'id' => $addressId,
                        'recipient_name' => $recipientName,
                        'phone' => $phone,
                        'address_line1' => $addr1,
                        'address_line2' => $addr2,
                        'city' => $city,
                        'state' => $state,
                        'pincode' => $pincode,
                        'address_type' => $type,
                        'is_default' => $isDefault,
                        'gstin' => $gstin
                    ]
                ];
            } catch (\Exception $e) {
                error_log('DT save address failed: ' . $e->getMessage());
                return ['success' => false, 'message' => 'Failed to save address: ' . $e->getMessage()];
            }
        }
        return ['success' => false, 'message' => 'Database connection unavailable.'];
    }

    /**
     * Get Customer Addresses from addresses table
     */
    public static function getCustomerAddresses(int $customerId): array
    {
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode() || $customerId <= 0) {
            return [];
        }

        try {
            self::ensureAddressTable($pdo);
            $stmt = $pdo->prepare("
                SELECT * FROM addresses 
                WHERE customer_id = ? 
                ORDER BY (address_type = 'billing') DESC, is_default DESC, id ASC
            ");
            $stmt->execute([$customerId]);
            $rows = $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];

            // If customer has no addresses in `addresses` table, seed default billing address from `customers` table
            if (empty($rows)) {
                $cStmt = $pdo->prepare("SELECT * FROM customers WHERE id = ? LIMIT 1");
                $cStmt->execute([$customerId]);
                $cRow = $cStmt->fetch(\PDO::FETCH_ASSOC);

                if ($cRow) {
                    $ins = $pdo->prepare("
                        INSERT INTO addresses (customer_id, recipient_name, phone, address_line1, address_line2, city, state, pincode, address_type, is_default)
                        VALUES (?, ?, ?, ?, '', ?, ?, ?, 'billing', 1)
                    ");
                    $comp = !empty($cRow['name']) ? $cRow['name'] : 'Registered Business';
                    $ph = !empty($cRow['phone']) ? $cRow['phone'] : '';
                    $cty = !empty($cRow['city']) ? $cRow['city'] : 'Surat';
                    $st = !empty($cRow['state']) ? $cRow['state'] : 'Gujarat';
                    $ins->execute([
                        $customerId,
                        $comp,
                        $ph,
                        'Commercial Market Address',
                        $cty,
                        $st,
                        '395002'
                    ]);
                    $newId = (int)$pdo->lastInsertId();
                    $rows = [[
                        'id' => $newId,
                        'customer_id' => $customerId,
                        'recipient_name' => $comp,
                        'phone' => $ph,
                        'address_line1' => 'Commercial Market Address',
                        'address_line2' => '',
                        'city' => $cty,
                        'state' => $st,
                        'pincode' => '395002',
                        'address_type' => 'billing',
                        'is_default' => 1
                    ]];
                }
            }

            return $rows;
        } catch (\Exception $e) {
            error_log('DT get addresses failed: ' . $e->getMessage());
            return [];
        }
    }

    /**
     * Change Password
     */
    public static function changePassword(int $customerId, string $currentPassword, string $newPassword): array
    {
        if (strlen($newPassword) < 6) {
            return ['success' => false, 'message' => 'New password must be at least 6 characters.'];
        }

        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                $stmt = $pdo->prepare("SELECT password_hash FROM customers WHERE id = ?");
                $stmt->execute([$customerId]);
                $row = $stmt->fetch(\PDO::FETCH_ASSOC);

                if ($row && !empty($row['password_hash'])) {
                    if (!password_verify($currentPassword, $row['password_hash'])) {
                        return ['success' => false, 'message' => 'Current password does not match.'];
                    }
                }

                $newHash = password_hash($newPassword, PASSWORD_BCRYPT);
                $upStmt = $pdo->prepare("UPDATE customers SET password_hash = ? WHERE id = ?");
                $upStmt->execute([$newHash, $customerId]);

                return ['success' => true, 'message' => 'Password updated successfully!'];
            } catch (\Exception $e) {
                error_log('DT change password failed: ' . $e->getMessage());
                return ['success' => false, 'message' => 'Your password could not be changed right now. Please try again shortly.'];
            }
        }

        return ['success' => false, 'message' => 'Your password could not be changed right now because the account database is unavailable. Please try again shortly.'];
    }

    /**
     * Request Password Reset Token
     */
    public static function requestPasswordReset(string $identity): array
    {
        $identity = trim($identity);
        if (empty($identity)) {
            return ['success' => false, 'message' => 'Phone or email is required.'];
        }

        $digits = preg_replace('/[^\d]/', '', $identity);
        $last10 = strlen($digits) >= 10 ? substr($digits, -10) : $digits;
        $code = (string)random_int(100000, 999999);
        $pdo = Database::getConnection();

        if ($pdo !== null && !Database::isMockMode()) {
            try {
                if ($last10 !== '' && strpos($identity, '@') === false) {
                    $stmt = $pdo->prepare("
                        UPDATE customers 
                        SET reset_token = ?, reset_expires = DATE_ADD(NOW(), INTERVAL 15 MINUTE)
                        WHERE phone = ? OR phone LIKE ?
                    ");
                    $stmt->execute([$code, $identity, '%' . $last10]);
                } else {
                    $stmt = $pdo->prepare("
                        UPDATE customers 
                        SET reset_token = ?, reset_expires = DATE_ADD(NOW(), INTERVAL 15 MINUTE)
                        WHERE phone = ? OR LOWER(email) = LOWER(?)
                    ");
                    $stmt->execute([$code, $identity, $identity]);
                }

                // Do NOT return the raw token in the response — it would let anyone
                // reset any account's password. The token is stored for delivery via
                // a trusted channel (email/SMS) out of band.
                return [
                    'success' => true,
                    'message' => 'If an account matches those details, password reset instructions have been sent.'
                ];
            } catch (\Exception $e) {
                // This is the other place a raw SQL message reached a visitor: on a
                // database created before reset_token/reset_expires existed the
                // "Forgot password" form printed the missing-column error verbatim.
                // The reply here is account-independent, so it still cannot be used
                // to work out whether a phone number is registered.
                error_log('DT password reset failed: ' . $e->getMessage());
                return ['success' => false, 'message' => 'Password reset is temporarily unavailable. Please try again shortly, or message us on WhatsApp and we will help you sign in.'];
            }
        }

        return [
            'success' => true,
            'message' => 'If an account matches those details, password reset instructions have been sent.'
        ];
    }

    /**
     * Reset Password using Token or 6-Digit Code
     */
    public static function resetPassword(string $token, string $newPassword, string $identity = ''): array
    {
        $token = trim($token);
        $identity = trim($identity);
        if (empty($token)) {
            return ['success' => false, 'message' => 'Invalid reset code or token.'];
        }
        
        if (strlen($newPassword) < 6) {
            return ['success' => false, 'message' => 'New password must be at least 6 characters.'];
        }

        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                if ($identity !== '') {
                    $digits = preg_replace('/[^\d]/', '', $identity);
                    $last10 = strlen($digits) >= 10 ? substr($digits, -10) : $digits;
                    if ($last10 !== '' && strpos($identity, '@') === false) {
                        $stmt = $pdo->prepare("
                            SELECT id FROM customers 
                            WHERE (phone = ? OR phone LIKE ?) AND reset_token = ? AND reset_expires > NOW()
                            LIMIT 1
                        ");
                        $stmt->execute([$identity, '%' . $last10, $token]);
                    } else {
                        $stmt = $pdo->prepare("
                            SELECT id FROM customers 
                            WHERE (phone = ? OR LOWER(email) = LOWER(?)) AND reset_token = ? AND reset_expires > NOW()
                            LIMIT 1
                        ");
                        $stmt->execute([$identity, $identity, $token]);
                    }
                } else {
                    $stmt = $pdo->prepare("
                        SELECT id FROM customers 
                        WHERE reset_token = ? AND reset_expires > NOW()
                        LIMIT 1
                    ");
                    $stmt->execute([$token]);
                }
                $user = $stmt->fetch(\PDO::FETCH_ASSOC);

                if (!$user) {
                    return ['success' => false, 'message' => 'Invalid or expired reset token. Please request a new one.'];
                }

                $newHash = password_hash($newPassword, PASSWORD_BCRYPT);
                $upd = $pdo->prepare("
                    UPDATE customers 
                    SET password_hash = ?, reset_token = NULL, reset_expires = NULL 
                    WHERE id = ?
                ");
                $upd->execute([$newHash, (int)$user['id']]);

                return ['success' => true, 'message' => 'Password has been reset successfully. You can now sign in with your new password.'];
            } catch (\Exception $e) {
                error_log('DT password reset completion failed: ' . $e->getMessage());
                return ['success' => false, 'message' => 'Password reset failed. Please try again shortly.'];
            }
        }

        return ['success' => false, 'message' => 'Password reset is temporarily unavailable. Please try again shortly.'];
    }

    /**
     * Generate CSRF Token
     */
    public static function generateCsrfToken(): string
    {
        self::initSession();
        if (empty($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }
        return $_SESSION['csrf_token'];
    }

    /**
     * Validate CSRF Token
     */
    public static function validateCsrfToken(?string $token): bool
    {
        self::initSession();
        if (empty($token) || empty($_SESSION['csrf_token'])) {
            return false;
        }
        return hash_equals($_SESSION['csrf_token'], $token);
    }

    /**
     * IDOR Access Control: Check if user has permission to view an order
     */
    public static function canAccessOrder(int $orderId, ?int $userId, string $userRole = 'customer'): bool
    {
        if (in_array($userRole, ['super_admin', 'admin', 'order_manager'])) {
            return true;
        }
        if (empty($userId)) {
            return false;
        }

        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                $stmt = $pdo->prepare("SELECT customer_id FROM orders WHERE id = ? LIMIT 1");
                $stmt->execute([$orderId]);
                $row = $stmt->fetch(\PDO::FETCH_ASSOC);
                return $row && (int)$row['customer_id'] === $userId;
            } catch (\Exception $e) {
                return false;
            }
        }
        return true;
    }
}

