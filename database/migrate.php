<?php
/**
 * migrate.php — Database Migration Runner & Schema Installer
 * DT Brand's & Jai Hanuman Tex — Live Hostinger Production Engine
 */

class DatabaseMigrationRunner {
    private string $migrationsPath;
    private ?string $masterSqlFile;
    private ?\PDO $pdo = null;
    private bool $pdoExplicitlySet = false;

    public function __construct(string $migrationsPath = __DIR__ . '/migrations', ?string $masterSqlFile = null) {
        $this->migrationsPath = $migrationsPath;
        $this->masterSqlFile = ($masterSqlFile !== null) ? $masterSqlFile : (__DIR__ . '/arniya_master_production.sql');
    }

    public function getPDO(): ?\PDO {
        if ($this->pdoExplicitlySet || $this->pdo !== null) {
            return $this->pdo;
        }

        // Load .env if CLI environment variables are not exported
        $envFile = dirname(__DIR__) . '/.env';
        if (is_file($envFile) && !getenv('DB_NAME')) {
            foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
                $line = trim($line);
                if ($line === '' || $line[0] === '#' || strpos($line, '=') === false) {
                    continue;
                }
                [$k, $v] = explode('=', $line, 2);
                $k = trim($k);
                $v = trim(trim($v), "\"'");
                if ($k !== '' && getenv($k) === false) {
                    putenv("{$k}={$v}");
                }
            }
        }

        $host = getenv('DB_HOST') ?: 'localhost';
        $port = getenv('DB_PORT') ?: '3306';
        $dbName = getenv('DB_NAME') ?: (getenv('DB_DATABASE') ?: '');
        $username = getenv('DB_USER') ?: (getenv('DB_USERNAME') ?: '');
        $password = getenv('DB_PASS') ?: (getenv('DB_PASSWORD') ?: '');

        try {
            $dsn = "mysql:host={$host};port={$port};dbname={$dbName};charset=utf8mb4";
            $initKey = defined('Pdo\\Mysql::ATTR_INIT_COMMAND') ? constant('Pdo\\Mysql::ATTR_INIT_COMMAND') : \PDO::MYSQL_ATTR_INIT_COMMAND;
            $options = [
                \PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION,
                \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_ASSOC,
                \PDO::ATTR_EMULATE_PREPARES => false,
                $initKey => "SET NAMES utf8mb4"
            ];
            $this->pdo = new \PDO($dsn, $username, $password, $options);
        } catch (\PDOException $e) {
            $this->pdo = null;
        }

        return $this->pdo;
    }

    public function setPDO(?\PDO $pdo): void {
        $this->pdo = $pdo;
        $this->pdoExplicitlySet = true;
    }

    public function listMigrations(): array {
        if (!is_dir($this->migrationsPath)) {
            return [];
        }
        $files = scandir($this->migrationsPath);
        $migrations = [];
        foreach ($files as $file) {
            if (pathinfo($file, PATHINFO_EXTENSION) === 'sql' || pathinfo($file, PATHINFO_EXTENSION) === 'php') {
                $migrations[] = $file;
            }
        }
        sort($migrations);
        return $migrations;
    }

    public function status(): array {
        $all = $this->listMigrations();
        $appliedMap = [];
        $pdo = $this->getPDO();
        if ($pdo !== null) {
            try {
                $rows = $pdo->query('SELECT `migration`, `checksum`, `applied_at` FROM `_migrations`')->fetchAll(\PDO::FETCH_ASSOC) ?: [];
                foreach ($rows as $r) {
                    $appliedMap[(string)$r['migration']] = [
                        'checksum' => (string)($r['checksum'] ?? ''),
                        'applied_at' => (string)($r['applied_at'] ?? ''),
                    ];
                }
            } catch (\Throwable $e) {
                // Ledger may not be initialized yet
            }
        }

        $report = [];
        foreach ($all as $m) {
            $path = $this->migrationsPath . '/' . $m;
            $diskHash = is_file($path) ? hash_file('sha256', $path) : '';
            $rec = $appliedMap[$m] ?? null;
            $status = 'PENDING';
            if ($rec !== null) {
                $status = ($rec['checksum'] !== '' && $diskHash !== '' && !hash_equals($rec['checksum'], $diskHash))
                    ? 'CHECKSUM_MISMATCH'
                    : 'APPLIED';
            }
            $report[] = [
                'migration' => $m,
                'status' => $status,
                'checksum' => $diskHash,
                'applied_at' => $rec['applied_at'] ?? null,
                'file_path' => $path
            ];
        }
        return $report;
    }

    public function runMigrations(bool $runAll = true): array {
        $pdo = $this->getPDO();
        if ($pdo === null) {
            return ['status' => 'error', 'message' => 'Cannot connect to database'];
        }

        $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
        $lockAcquired = false;

        if ($driver !== 'sqlite') {
            try {
                $lockRow = $pdo->query("SELECT GET_LOCK('dtbrand_migrations', 10)")->fetchColumn();
                if ((int)$lockRow !== 1) {
                    return ['status' => 'error', 'message' => 'Could not acquire migration advisory lock (another migration is running).'];
                }
                $lockAcquired = true;
            } catch (\Throwable $e) {
                return ['status' => 'error', 'message' => 'Failed to acquire migration lock: ' . $e->getMessage()];
            }
        }

        try {
            if ($driver === 'sqlite') {
                $pdo->exec("CREATE TABLE IF NOT EXISTS `_migrations` (
                    `id` INTEGER PRIMARY KEY AUTOINCREMENT,
                    `migration` VARCHAR(255) NOT NULL UNIQUE,
                    `checksum` VARCHAR(64) NULL,
                    `applied_at` DATETIME DEFAULT CURRENT_TIMESTAMP
                );");
                $cols = $pdo->query("PRAGMA table_info(`_migrations`)")->fetchAll(\PDO::FETCH_ASSOC);
                $colNames = array_map(static fn($c) => (string)($c['name'] ?? ''), $cols ?: []);
                if (!in_array('checksum', $colNames, true)) {
                    $pdo->exec("ALTER TABLE `_migrations` ADD COLUMN `checksum` VARCHAR(64) NULL");
                }
            } else {
                $pdo->exec("CREATE TABLE IF NOT EXISTS `_migrations` (
                    `id` INT AUTO_INCREMENT PRIMARY KEY,
                    `migration` VARCHAR(255) NOT NULL UNIQUE,
                    `checksum` VARCHAR(64) NULL,
                    `applied_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");
                $chk = $pdo->query("SHOW COLUMNS FROM `_migrations` LIKE 'checksum'")->fetch();
                if (!$chk) {
                    $pdo->exec("ALTER TABLE `_migrations` ADD COLUMN `checksum` VARCHAR(64) NULL AFTER `migration`");
                }
            }

            $applied = [];
            $rows = $pdo->query('SELECT `migration`, `checksum` FROM `_migrations`')->fetchAll(\PDO::FETCH_ASSOC) ?: [];
            foreach ($rows as $r) {
                $applied[(string)$r['migration']] = (string)($r['checksum'] ?? '');
            }

            $upsertSql = ($driver === 'sqlite')
                ? 'INSERT INTO `_migrations` (`migration`, `checksum`, `applied_at`) VALUES (?, ?, ?) ON CONFLICT(`migration`) DO UPDATE SET `checksum` = excluded.`checksum`'
                : 'INSERT INTO `_migrations` (`migration`, `checksum`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `checksum` = COALESCE(`checksum`, VALUES(`checksum`))';

            $results = [];

            // 1. Run master production SQL only on a completely fresh DB when configured
            if (!empty($this->masterSqlFile) && is_file($this->masterSqlFile) && !array_key_exists(basename($this->masterSqlFile), $applied) && empty($applied)) {
                $masterName = basename($this->masterSqlFile);
                $sql = (string)file_get_contents($this->masterSqlFile);
                $sum = hash('sha256', $sql);
                $pdo->exec($sql);
                $stmt = $pdo->prepare($upsertSql);
                $stmt->execute($driver === 'sqlite' ? [$masterName, $sum, date('Y-m-d H:i:s')] : [$masterName, $sum]);
                $results[] = [
                    'file' => $masterName,
                    'checksum' => $sum,
                    'status' => 'EXECUTED_SUCCESSFULLY'
                ];
            }

            // 2. Run all migrations in sequential order — fail closed on first SQL error or checksum drift
            if ($runAll) {
                $migrations = $this->listMigrations();
                foreach ($migrations as $mFile) {
                    $filePath = $this->migrationsPath . '/' . $mFile;
                    $diskSum = is_file($filePath) ? (string)hash_file('sha256', $filePath) : '';

                    if (array_key_exists($mFile, $applied)) {
                        $recorded = $applied[$mFile];
                        if ($recorded !== '' && $diskSum !== '' && !hash_equals($recorded, $diskSum)) {
                            $results[] = [
                                'file' => $mFile,
                                'status' => 'ERROR_CHECKSUM_MISMATCH',
                                'expected_checksum' => $recorded,
                                'actual_checksum' => $diskSum,
                            ];
                            return [
                                'status' => 'error',
                                'message' => "Checksum mismatch detected for already-applied migration {$mFile}. Refusing to proceed.",
                                'executed' => $results,
                            ];
                        }
                        if ($recorded === '' && $diskSum !== '') {
                            $backfill = $pdo->prepare('UPDATE `_migrations` SET `checksum` = ? WHERE `migration` = ?');
                            $backfill->execute([$diskSum, $mFile]);
                        }
                        $results[] = [
                            'file' => $mFile,
                            'checksum' => $diskSum,
                            'status' => 'ALREADY_APPLIED'
                        ];
                        continue;
                    }

                    if (pathinfo($mFile, PATHINFO_EXTENSION) === 'sql') {
                        $sql = (string)file_get_contents($filePath);
                        $pdo->exec($sql);
                        $stmt = $pdo->prepare($upsertSql);
                        $stmt->execute($driver === 'sqlite' ? [$mFile, $diskSum, date('Y-m-d H:i:s')] : [$mFile, $diskSum]);
                        $results[] = [
                            'file' => $mFile,
                            'checksum' => $diskSum,
                            'status' => 'EXECUTED_SUCCESSFULLY'
                        ];
                    }
                }
            }

            // 3. Fetch table statistics
            $tables = [];
            $tableCounts = [];
            if ($driver === 'sqlite') {
                $stmt = $pdo->query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'");
            } else {
                $stmt = $pdo->query('SHOW TABLES');
            }
            $tables = $stmt ? ($stmt->fetchAll(\PDO::FETCH_COLUMN) ?: []) : [];
            foreach ($tables as $t) {
                if (!preg_match('/^[a-zA-Z0-9_]+$/', (string)$t)) {
                    continue;
                }
                $cStmt = $pdo->query("SELECT COUNT(*) FROM `{$t}`");
                $tableCounts[$t] = (int)$cStmt->fetchColumn();
            }

            return [
                'status' => 'success',
                'executed' => $results,
                'tables_count' => count($tables),
                'tables' => $tableCounts
            ];
        } catch (\Throwable $e) {
            return [
                'status' => 'error',
                'message' => 'Migration halted on error: ' . $e->getMessage(),
                'executed' => $results ?? []
            ];
        } finally {
            if ($lockAcquired) {
                try {
                    $pdo->query("SELECT RELEASE_LOCK('dtbrand_migrations')");
                } catch (\Throwable $ignore) {
                }
            }
        }
    }
}

// Support direct execution via Web with Auth or CLI
$isDirectRun = false;
if (php_sapi_name() === 'cli') {
    $script = basename($argv[0] ?? '');
    $isDirectRun = ($script === 'migrate.php');
} else {
    $script = basename($_SERVER['SCRIPT_FILENAME'] ?? '');
    $isDirectRun = ($script === 'migrate.php');
}

if ($isDirectRun) {
    $isCli = (php_sapi_name() === 'cli');
    $authKey = (string)($_GET['key'] ?? '');
    $envKey = (string)(getenv('DT_MIGRATE_KEY') ?: '');
    $webAuthorized = (!$isCli && $envKey !== '' && strlen($envKey) >= 24 && hash_equals($envKey, $authKey));

    if ($isCli || $webAuthorized) {
        $runner = new DatabaseMigrationRunner();
        $cliArg = ($isCli && isset($argv[1])) ? $argv[1] : '';
        $action = $_GET['action'] ?? ($cliArg ?: ($isCli ? 'cli' : 'status'));

        if ($action === 'run' || $action === 'run_all' || $action === 'migrate' || $action === '--run') {
            $result = $runner->runMigrations(true);
            if ($isCli) {
                echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n";
            } else {
                header('Content-Type: application/json');
                echo json_encode($result, JSON_PRETTY_PRINT);
            }
            exit(isset($result['status']) && $result['status'] === 'success' ? 0 : 1);
        }

        if ($isCli) {
            echo "=== DT Brand's Database Migration Runner ===\n";
            $status = $runner->status();
            foreach ($status as $s) {
                echo " - [{$s['status']}] {$s['migration']}\n";
            }
            echo "Total migrations detected: " . count($status) . "\n";
        } else {
            header('Content-Type: application/json');
            echo json_encode(['status' => 'ready', 'migrations' => $runner->status()], JSON_PRETTY_PRINT);
            exit;
        }
    } else {
        http_response_code(403);
        header('Content-Type: application/json');
        echo json_encode(['error' => 'Forbidden: Invalid key'], JSON_PRETTY_PRINT);
        exit;
    }
}
