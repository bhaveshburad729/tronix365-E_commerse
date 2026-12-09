<?php
// PHP Meta-tag Injector for React SPA (Hostinger/Apache)
// Intercepts search engines and injects SEO meta tags & structured data.

$baseUrl = "https://www.tronix365.in/e-commerse";

// Shared helper to load environment variables from server env or local .env files
function getEnvConfigValue($keys, $default = null) {
    foreach ((array)$keys as $key) {
        $val = getenv($key);
        if ($val !== false && trim($val) !== '') {
            return trim($val);
        }
    }

    $paths = [
        __DIR__ . '/.env',
        __DIR__ . '/.env.production',
        __DIR__ . '/../.env',
        __DIR__ . '/../.env.production',
        __DIR__ . '/../backend/.env',
        __DIR__ . '/backend/.env',
    ];

    foreach ($paths as $path) {
        if (file_exists($path)) {
            $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
            foreach ($lines as $line) {
                if (strpos(trim($line), '#') === 0) continue;
                $parts = explode('=', $line, 2);
                if (count($parts) === 2 && in_array(trim($parts[0]), (array)$keys, true)) {
                    $val = trim($parts[1], " \t\n\r\0\x0B\"'");
                    if ($val !== '') {
                        return $val;
                    }
                }
            }
        }
    }
    return $default;
}

function getApiUrl() {
    return getEnvConfigValue(['VITE_API_URL', 'API_URL'], "https://tronix365-e-commerse-lk8l.onrender.com");
}

$apiUrl = getApiUrl();

function getDatabaseUrl() {
    return getEnvConfigValue(['DATABASE_URL'], null);
}

function getMerchantStoreCode() {
    $fromQuery = isset($_GET['store_code']) ? trim((string)$_GET['store_code']) : '';
    if ($fromQuery !== '') {
        return $fromQuery;
    }
    return getEnvConfigValue(['GOOGLE_MERCHANT_STORE_CODE'], '');
}

// Normalize function matching frontend src/utils/slugify.js (dots become dashes)
function phpNormalize($s) {
    if (!$s) return "";
    $t = html_entity_decode((string)$s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $t = strtolower(trim($t));
    $t = str_ireplace(['&amp;', '&'], '', $t);
    $t = str_replace(['.', '_'], '-', $t);
    $t = preg_replace('/\s+/', '-', $t);
    $t = preg_replace('/[^\w\-]+/', '', $t);
    $t = preg_replace('/--+/', '-', $t);
    return trim($t, '-');
}

// Legacy normalizer (dots stripped) so old URLs can still resolve and 301-redirect
function phpNormalizeLegacy($s) {
    if (!$s) return "";
    $t = strtolower((string)$s);
    $t = preg_replace('/[^a-z0-9\s_-]/', '', $t);
    $t = preg_replace('/[\s_-]+/', '-', $t);
    return trim($t, '-');
}

// Robust URL fetching using cURL (fallback to file_get_contents)
function fetchUrl($url, $timeout = 5.0, $accept = 'application/json') {
    if (function_exists('curl_init')) {
        $ch = curl_init();
        curl_setopt($ch, CURLOPT_URL, $url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_TIMEOUT, $timeout);
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
        curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, false);
        curl_setopt($ch, CURLOPT_HTTPHEADER, [
            "Accept: $accept"
        ]);
        $response = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($httpCode === 200) {
            return $response;
        }
        return false;
    } else {
        $ctx = stream_context_create([
            'http' => [
                'timeout' => $timeout,
                'header' => "Accept: $accept\r\n"
            ]
        ]);
        return @file_get_contents($url, false, $ctx);
    }
}

// Initialize direct PostgreSQL connection using PDO (highly available, bypasses Render cold starts)
$pdo = null;
$dbUrl = getDatabaseUrl();
if ($dbUrl && extension_loaded('pdo') && in_array('pgsql', PDO::getAvailableDrivers())) {
    $parsedUrl = parse_url($dbUrl);
    if ($parsedUrl) {
        $host = $parsedUrl['host'] ?? 'localhost';
        $port = $parsedUrl['port'] ?? 5432;
        $dbname = ltrim($parsedUrl['path'] ?? '', '/');
        $user = $parsedUrl['user'] ?? '';
        $pass = $parsedUrl['pass'] ?? '';
        
        $sslmode = "require";
        if (isset($parsedUrl['query'])) {
            parse_str($parsedUrl['query'], $queryParams);
            if (isset($queryParams['sslmode'])) {
                $sslmode = $queryParams['sslmode'];
            }
        }
        
        $dsn = "pgsql:host=$host;port=$port;dbname=$dbname;sslmode=$sslmode";
        try {
            $pdo = new PDO($dsn, $user, $pass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_TIMEOUT => 3
            ]);
        } catch (Throwable $e) {
            $pdo = null;
            error_log("Database connection failed: " . $e->getMessage());
        }
    }
}

// 1. Determine request path
$requestUri = $_SERVER['REQUEST_URI'];
$parsedRequestUrl = parse_url($requestUri);
$cleanPath = $parsedRequestUrl['path'];

// Remove subdirectory path /e-commerse/ from request robustly (only from the start of path)
$path = $cleanPath;
if (strpos($path, '/e-commerse') === 0) {
    $path = substr($path, strlen('/e-commerse'));
}
$path = trim($path, '/');

function xmlEscapeStr($str) {
    return htmlspecialchars((string)$str, ENT_XML1 | ENT_QUOTES, 'UTF-8');
}

function isPlaceholderImg($img) {
    if (empty($img) || !is_string($img)) return true;
    $lower = strtolower(trim($img));
    if ($lower === '') return true;
    return strpos($lower, 'placehold.co') !== false
        || strpos($lower, 'no+image') !== false
        || strpos($lower, 'no image') !== false
        || strpos($lower, 'data:') === 0
        || strpos($lower, 'localhost') !== false
        || strpos($lower, '127.0.0.1') !== false;
}

function resolveFeedImageUrl($rawImg, $apiUrl) {
    if (isPlaceholderImg($rawImg)) return null;
    $clean = str_replace(' ', '%20', trim($rawImg));
    if (strpos($clean, 'http://res.cloudinary.com/') === 0) {
        $clean = 'https://' . substr($clean, strlen('http://'));
    }
    if (strpos($clean, 'http://') === 0 || strpos($clean, 'https://') === 0) {
        return $clean;
    }
    return rtrim($apiUrl, '/') . '/' . ltrim($clean, '/');
}

function loadCatalogProducts($pdo, $apiUrl) {
    $products = null;
    if ($pdo) {
        try {
            $stmt = $pdo->query("SELECT id, title, description, category, skv, sku, image, images, price, stock, is_price_pending, tower_order_only FROM products ORDER BY id ASC");
            $products = $stmt->fetchAll();
        } catch (Throwable $e) {
            $products = null;
        }
    }
    if (!$products) {
        $response = fetchUrl("$apiUrl/products?limit=1000", 5.0);
        if ($response) {
            $products = json_decode($response, true);
        }
    }
    if (!$products) {
        $jsonPath = __DIR__ . '/products_metadata.json';
        if (file_exists($jsonPath)) {
            $products = json_decode(file_get_contents($jsonPath), true);
        }
    }
    return is_array($products) ? $products : [];
}

function loadCatalogCategories($pdo, $apiUrl) {
    $cats = [];
    if ($pdo) {
        try {
            $stmt = $pdo->query("SELECT name FROM categories WHERE is_active = TRUE ORDER BY sort_order ASC, name ASC");
            $rows = $stmt->fetchAll();
            foreach ($rows as $r) {
                $slug = phpNormalize($r['name'] ?? '');
                if ($slug !== '') {
                    $cats[] = "/category/$slug";
                }
            }
        } catch (Throwable $e) {
            $cats = [];
        }
    }
    if (empty($cats)) {
        $response = fetchUrl("$apiUrl/categories", 4.0);
        if ($response) {
            $decoded = json_decode($response, true);
            if (is_array($decoded)) {
                foreach ($decoded as $c) {
                    $name = is_string($c) ? $c : ($c['name'] ?? ($c['category'] ?? ''));
                    $slug = phpNormalize($name);
                    if ($slug !== '') {
                        $cats[] = "/category/$slug";
                    }
                }
            }
        }
    }
    if (empty($cats)) {
        return [
            '/category/development-boards',
            '/category/sensors',
            '/category/modules',
            '/category/motors',
            '/category/battery',
            '/category/displays',
            '/category/relays',
            '/category/led',
            '/category/wheels',
            '/category/socket',
            '/category/connector',
            '/category/keypad',
            '/category/switches',
            '/category/cables',
            '/category/miscellaneous',
            '/category/other',
        ];
    }
    return array_values(array_unique($cats));
}

function loadCatalogBlogs($pdo, $apiUrl) {
    if ($pdo) {
        try {
            $stmt = $pdo->query("SELECT slug, title, summary, cover_image, category, author_name, updated_at, created_at FROM blog_posts WHERE is_published = TRUE AND status = 'published' ORDER BY created_at DESC");
            $rows = $stmt->fetchAll();
            if (is_array($rows)) {
                return $rows;
            }
        } catch (Throwable $e) {
            // Fall through to API fallback
        }
    }
    $response = fetchUrl("$apiUrl/blogs?limit=50", 5.0);
    if ($response) {
        $decoded = json_decode($response, true);
        $posts = isset($decoded['posts']) && is_array($decoded['posts']) ? $decoded['posts'] : (is_array($decoded) ? $decoded : []);
        return array_values(array_filter($posts, function ($p) {
            return !empty($p['slug']) && (!isset($p['is_published']) || $p['is_published'] !== false);
        }));
    }
    return [];
}

function loadPublishedGallerySession($pdo, $apiUrl) {
    $session = null;
    if ($pdo) {
        try {
            $stmt = $pdo->query("SELECT id, slug, title, subtitle, category, photos, is_published, sort_order, updated_at FROM gallery_sessions WHERE is_published = TRUE ORDER BY COALESCE(sort_order, 0) ASC, id ASC LIMIT 1");
            $row = $stmt->fetch();
            if (is_array($row)) {
                $session = $row;
            }
        } catch (Throwable $e) {
            try {
                $stmt = $pdo->query("SELECT id, title, subtitle, photos, is_published, updated_at FROM gallery_sessions WHERE is_published = TRUE ORDER BY id ASC LIMIT 1");
                $row = $stmt->fetch();
                if (is_array($row)) {
                    $session = $row;
                }
            } catch (Throwable $e2) {
                $session = null;
            }
        }
    }
    if (!$session) {
        $response = fetchUrl("$apiUrl/gallery", 5.0);
        if ($response) {
            $decoded = json_decode($response, true);
            if (is_array($decoded) && !empty($decoded['session']) && is_array($decoded['session'])) {
                $session = $decoded['session'];
            }
        }
    }
    if (!is_array($session)) {
        return null;
    }
    $photos = $session['photos'] ?? [];
    if (is_string($photos)) {
        $decodedPhotos = json_decode($photos, true);
        $photos = is_array($decodedPhotos) ? $decodedPhotos : [];
    }
    $session['photos'] = is_array($photos) ? array_values(array_filter($photos, 'is_array')) : [];
    return $session;
}

// DYNAMIC SITEMAP INTERCEPTION (Queries Neon DB directly to avoid Render timeouts)
if ($path === 'sitemap.xml') {
    header("Content-Type: application/xml; charset=utf-8");
    $products = loadCatalogProducts($pdo, $apiUrl);
    $blogs = loadCatalogBlogs($pdo, $apiUrl);
    $gallerySession = loadPublishedGallerySession($pdo, $apiUrl);
    
    $staticRoutes = ['', '/shop', '/categories', '/blogs', '/gallery', '/tower-orders', '/about', '/contact', '/terms', '/privacy', '/return-refund'];
    $categoryRoutes = loadCatalogCategories($pdo, $apiUrl);
    
    $xml = '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
    $xml .= '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">' . "\n";
    
    foreach ($staticRoutes as $r) {
        $priority = ($r === '') ? '1.0' : (($r === '/shop' || $r === '/categories' || $r === '/blogs') ? '0.8' : ($r === '/gallery' ? '0.7' : '0.5'));
        $loc = ($r === '') ? "$baseUrl/" : "$baseUrl$r";
        if ($r === '/gallery') {
            $galleryImagesXml = '';
            $galleryTitle = is_array($gallerySession) ? plainTextMeta($gallerySession['title'] ?? '') : '';
            $galleryPhotos = (is_array($gallerySession) && is_array($gallerySession['photos'] ?? null)) ? $gallerySession['photos'] : [];
            foreach ($galleryPhotos as $gp) {
                $resolvedImg = resolveFeedImageUrl($gp['url'] ?? '', $apiUrl);
                if (!$resolvedImg) continue;
                $rawCap = plainTextMeta($gp['caption'] ?? '');
                $rawMaker = plainTextMeta($gp['maker_name'] ?? '');
                $imgCaption = $rawCap;
                if ($rawMaker !== '') {
                    $imgCaption = $imgCaption !== '' ? "$imgCaption — Built by $rawMaker" : "Built by $rawMaker";
                }
                $galleryImagesXml .= "    <image:image>\n";
                $galleryImagesXml .= "      <image:loc>" . xmlEscapeStr($resolvedImg) . "</image:loc>\n";
                if ($imgCaption !== '') {
                    $galleryImagesXml .= "      <image:caption>" . xmlEscapeStr($imgCaption) . "</image:caption>\n";
                }
                $imgTitle = $rawCap !== '' ? $rawCap : $galleryTitle;
                if ($imgTitle !== '') {
                    $galleryImagesXml .= "      <image:title>" . xmlEscapeStr($imgTitle) . "</image:title>\n";
                }
                $galleryImagesXml .= "    </image:image>\n";
            }
            $lastmodXml = '';
            if (is_array($gallerySession) && !empty($gallerySession['updated_at'])) {
                $lastmodXml = "    <lastmod>" . xmlEscapeStr(substr((string)$gallerySession['updated_at'], 0, 10)) . "</lastmod>\n";
            }
            $xml .= "  <url>\n    <loc>" . xmlEscapeStr($loc) . "</loc>\n$lastmodXml    <changefreq>daily</changefreq>\n    <priority>$priority</priority>\n$galleryImagesXml  </url>\n";
        } else {
            $xml .= "  <url>\n    <loc>$loc</loc>\n    <changefreq>daily</changefreq>\n    <priority>$priority</priority>\n  </url>\n";
        }
    }
    
    foreach ($categoryRoutes as $r) {
        $xml .= "  <url>\n    <loc>$baseUrl$r</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>\n";
    }

    foreach ($blogs as $b) {
        $bSlug = trim((string)($b['slug'] ?? ''));
        if ($bSlug !== '') {
            $lastmod = !empty($b['updated_at']) ? substr((string)$b['updated_at'], 0, 10) : date('Y-m-d');
            $xml .= "  <url>\n    <loc>" . xmlEscapeStr("$baseUrl/blog/$bSlug") . "</loc>\n    <lastmod>$lastmod</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n";
        }
    }
    
    foreach ($products as $p) {
        $slug = phpNormalize($p['title'] ?? '');
        if (!empty($slug)) {
            $xml .= "  <url>\n    <loc>$baseUrl/product/$slug</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>\n  </url>\n";
        }
    }
    
    $xml .= '</urlset>';
    echo $xml;
    exit;
}

function buildNormalizedMerchantItems($products, $baseUrl, $apiUrl) {
    $seenIds = [];
    $items = [];

    foreach ($products as $p) {
        $pTitle = trim($p['title'] ?? '');
        $price = isset($p['price']) ? (float)$p['price'] : 0.0;
        $isPending = !empty($p['is_price_pending']);
        if ($pTitle === '' || $isPending || $price <= 0) {
            continue;
        }

        $slug = phpNormalize($pTitle);
        if ($slug === '') {
            continue;
        }

        $imgUrls = [];
        $primaryImg = resolveFeedImageUrl($p['image'] ?? '', $apiUrl);
        if ($primaryImg) {
            $imgUrls[] = $primaryImg;
        }
        $gallery = $p['images'] ?? null;
        if (is_string($gallery)) {
            $gallery = json_decode($gallery, true);
        }
        if (is_array($gallery)) {
            foreach ($gallery as $gImg) {
                $resolved = resolveFeedImageUrl($gImg, $apiUrl);
                if ($resolved && !in_array($resolved, $imgUrls, true)) {
                    $imgUrls[] = $resolved;
                }
            }
        }
        if (empty($imgUrls)) {
            continue;
        }

        $cat = trim($p['category'] ?? 'Electronics') ?: 'Electronics';
        $catCode = substr(preg_replace('/[^A-Za-z]/', '', $cat), 0, 3);
        $catCode = strtoupper($catCode ?: 'MSC');
        $prodId = $p['id'] ?? '';
        $rawSku = trim($p['skv'] ?? ($p['sku'] ?? ''));
        $itemId = $rawSku !== '' ? $rawSku : "TRX-{$catCode}-{$prodId}";
        if (isset($seenIds[$itemId])) {
            $itemId = "{$itemId}-{$prodId}";
        }
        $seenIds[$itemId] = true;

        $rawDesc = trim(strip_tags((string)($p['description'] ?? '')));
        if (strlen($rawDesc) < 30) {
            $rawDesc = "Buy genuine $pTitle online at Tronix365 India. High-quality " . strtolower($cat) . " component for prototyping, IoT, robotics, and embedded electronics projects with fast pan-India shipping.";
        }
        $cleanTitle = preg_replace('/\s+/', ' ', html_entity_decode(strip_tags($pTitle), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        if (strlen($cleanTitle) > 150) {
            $cleanTitle = rtrim(substr($cleanTitle, 0, 147)) . '...';
        }
        $cleanDesc = preg_replace('/\s+/', ' ', html_entity_decode($rawDesc, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        if (strlen($cleanDesc) > 5000) {
            $cleanDesc = rtrim(substr($cleanDesc, 0, 4997)) . '...';
        }

        $stock = isset($p['stock']) ? max(0, (int)$p['stock']) : 0;
        $towerOnly = !empty($p['tower_order_only']);
        $effectiveStock = $towerOnly ? 0 : $stock;

        $items[] = [
            'id' => $itemId,
            'title' => $cleanTitle,
            'description' => $cleanDesc,
            'link' => "$baseUrl/product/$slug",
            'images' => $imgUrls,
            'availability' => $effectiveStock > 0 ? 'in_stock' : 'out_of_stock',
            'quantity' => $effectiveStock,
            'price' => number_format($price, 2, '.', '') . ' INR',
            'category' => $cat,
        ];
    }

    return $items;
}

// GOOGLE MERCHANT CENTER PRODUCT FEED (RSS 2.0 XML)
if ($path === 'google-merchant-feed.xml') {
    header("Content-Type: application/xml; charset=utf-8");
    header("Cache-Control: public, max-age=1800");

    // If direct DB is unavailable, proxy the live FastAPI feed endpoint first
    if (!$pdo) {
        $backendFeed = fetchUrl("$apiUrl/feed/google-merchant.xml", 8.0, 'application/xml');
        if ($backendFeed && strpos($backendFeed, '<rss') !== false) {
            echo $backendFeed;
            exit;
        }
    }

    $products = loadCatalogProducts($pdo, $apiUrl);
    $itemsXml = "";

    foreach (buildNormalizedMerchantItems($products, $baseUrl, $apiUrl) as $item) {
        $additionalImgs = '';
        foreach (array_slice($item['images'], 1, 10) as $extraImg) {
            $additionalImgs .= "\n      <g:additional_image_link>" . xmlEscapeStr($extraImg) . "</g:additional_image_link>";
        }

        $itemsXml .= "    <item>\n"
            . "      <g:id>" . xmlEscapeStr($item['id']) . "</g:id>\n"
            . "      <g:title>" . xmlEscapeStr($item['title']) . "</g:title>\n"
            . "      <g:description>" . xmlEscapeStr($item['description']) . "</g:description>\n"
            . "      <g:link>" . xmlEscapeStr($item['link']) . "</g:link>\n"
            . "      <g:image_link>" . xmlEscapeStr($item['images'][0]) . "</g:image_link>"
            . $additionalImgs . "\n"
            . "      <g:availability>{$item['availability']}</g:availability>\n"
            . "      <g:price>{$item['price']}</g:price>\n"
            . "      <g:condition>new</g:condition>\n"
            . "      <g:brand>Tronix365</g:brand>\n"
            . "      <g:mpn>" . xmlEscapeStr($item['id']) . "</g:mpn>\n"
            . "      <g:identifier_exists>no</g:identifier_exists>\n"
            . "      <g:product_type>" . xmlEscapeStr($item['category']) . "</g:product_type>\n"
            . "      <g:shipping>\n"
            . "        <g:country>IN</g:country>\n"
            . "        <g:service>Standard</g:service>\n"
            . "        <g:price>69.00 INR</g:price>\n"
            . "      </g:shipping>\n"
            . "    </item>\n";
    }

    echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n"
        . '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">' . "\n"
        . "  <channel>\n"
        . "    <title>Tronix365 Product Feed</title>\n"
        . "    <link>" . xmlEscapeStr("$baseUrl/") . "</link>\n"
        . "    <description>Electronic components, microcontrollers, sensors, and IoT modules from Tronix365 India.</description>\n"
        . $itemsXml
        . "  </channel>\n"
        . "</rss>\n";
    exit;
}

// GOOGLE MERCHANT CENTER LOCAL PRODUCT INVENTORY FEED (RSS 2.0 XML)
if ($path === 'google-local-inventory-feed.xml') {
    $storeCode = getMerchantStoreCode();
    if ($storeCode === '') {
        http_response_code(400);
        header("Content-Type: application/json; charset=utf-8");
        echo json_encode([
            "error" => "Missing Google Business Profile store_code. Pass ?store_code=YOUR_CODE or set GOOGLE_MERCHANT_STORE_CODE in .env."
        ]);
        exit;
    }

    header("Content-Type: application/xml; charset=utf-8");
    header("Cache-Control: public, max-age=1800");

    if (!$pdo) {
        $backendFeed = fetchUrl("$apiUrl/feed/google-local-inventory.xml?store_code=" . rawurlencode($storeCode), 8.0, 'application/xml');
        if ($backendFeed && strpos($backendFeed, '<rss') !== false) {
            echo $backendFeed;
            exit;
        }
    }

    $products = loadCatalogProducts($pdo, $apiUrl);
    $itemsXml = "";
    foreach (buildNormalizedMerchantItems($products, $baseUrl, $apiUrl) as $item) {
        $itemsXml .= "    <item>\n"
            . "      <g:store_code>" . xmlEscapeStr($storeCode) . "</g:store_code>\n"
            . "      <g:id>" . xmlEscapeStr($item['id']) . "</g:id>\n"
            . "      <g:availability>{$item['availability']}</g:availability>\n"
            . "      <g:quantity>{$item['quantity']}</g:quantity>\n"
            . "      <g:price>{$item['price']}</g:price>\n"
            . "    </item>\n";
    }

    echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n"
        . '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">' . "\n"
        . "  <channel>\n"
        . "    <title>Tronix365 Local Store Inventory Feed</title>\n"
        . "    <link>" . xmlEscapeStr("$baseUrl/") . "</link>\n"
        . "    <description>In-store inventory feed for Tronix365 physical shop.</description>\n"
        . $itemsXml
        . "  </channel>\n"
        . "</rss>\n";
    exit;
}

// Defaults
$title = "Tronix365 | Premium Electronic Components";
$description = "Shop high-quality Arduino boards, sensors, ESP32 modules, robotics parts, and IoT devices at Tronix365.";
$image = $baseUrl . "/Tronix3650final_circular.png";
$ogType = "website";
$robotsDirective = "index, follow";
$includeCanonical = true;

// Canonical URL cleanup: remove query parameters and trailing slashes consistently
$url = "https://www.tronix365.in" . rtrim($cleanPath, '/');
if ($cleanPath === '/e-commerse' || $cleanPath === '/e-commerse/') {
    $url = "https://www.tronix365.in/e-commerse/";
}
$extraHead = "";
$ssrBody = "";

function loadRelatedSsrProducts($pdo, $category, $excludeId, $limit = 6) {
    $related = [];
    if ($pdo && $category !== '') {
        try {
            $stmt = $pdo->prepare("SELECT id, title, price FROM products WHERE category = :cat AND id != :eid AND COALESCE(is_price_pending, FALSE) = FALSE AND price > 0 ORDER BY id DESC LIMIT :lim");
            $stmt->bindValue(':cat', $category, PDO::PARAM_STR);
            $stmt->bindValue(':eid', (int)$excludeId, PDO::PARAM_INT);
            $stmt->bindValue(':lim', (int)$limit, PDO::PARAM_INT);
            $stmt->execute();
            $rows = $stmt->fetchAll();
            if (is_array($rows) && !empty($rows)) {
                return $rows;
            }
        } catch (Throwable $e) {
            $related = [];
        }
    }
    $jsonPath = __DIR__ . '/products_metadata.json';
    if (file_exists($jsonPath)) {
        $data = json_decode(file_get_contents($jsonPath), true);
        if (is_array($data)) {
            $catSlug = phpNormalize($category);
            foreach ($data as $item) {
                if ((int)($item['id'] ?? 0) === (int)$excludeId) continue;
                if ($catSlug !== '' && phpNormalize($item['category'] ?? '') !== $catSlug) continue;
                if (empty($item['title']) || (float)($item['price'] ?? 0) <= 0) continue;
                $related[] = $item;
                if (count($related) >= $limit) break;
            }
        }
    }
    return $related;
}

function buildProductSsrBody($product, $baseUrl, $canonicalUrl, $imageUrl, $descRaw, $sku, $relatedProducts = []) {
    $name = escapeMeta($product['title'] ?? '');
    $cat = trim((string)($product['category'] ?? 'Electronics')) ?: 'Electronics';
    $catSlug = phpNormalize($cat);
    $catLink = "$baseUrl/category/$catSlug";
    $price = isset($product['price']) ? number_format((float)$product['price'], 2, '.', '') : '0.00';
    $towerOnly = !empty($product['tower_order_only']);
    $stock = isset($product['stock']) ? max(0, (int)$product['stock']) : 0;
    $effectiveStock = $towerOnly ? 0 : $stock;
    $stockLabel = $effectiveStock > 0 ? 'In Stock' : ($towerOnly ? 'Factory On-Demand (Out of Stock)' : 'Out of Stock');

    $html = "<main style=\"background:#09090b;color:#f4f4f5;font-family:system-ui,sans-serif;padding:24px;max-width:1100px;margin:0 auto;\">\n"
        . "  <nav aria-label=\"Breadcrumb\"><a href=\"" . escapeMeta("$baseUrl/") . "\">Home</a> &gt; "
        . "<a href=\"" . escapeMeta($catLink) . "\">" . escapeMeta($cat) . "</a> &gt; "
        . "<span>$name</span></nav>\n"
        . "  <h1>$name</h1>\n"
        . "  <img src=\"" . escapeMeta($imageUrl) . "\" alt=\"$name\" width=\"400\" height=\"400\" />\n"
        . "  <p><strong>Price:</strong> &#8377;$price INR | <strong>Availability:</strong> $stockLabel | <strong>SKU:</strong> " . escapeMeta($sku) . "</p>\n"
        . "  <section><h2>Product Description</h2><p>" . escapeMeta($descRaw) . "</p></section>\n";

    $specs = $product['specs'] ?? null;
    if (is_string($specs)) {
        $decodedSpecs = json_decode($specs, true);
        if (is_array($decodedSpecs)) {
            $specs = $decodedSpecs;
        }
    }
    if (is_array($specs) && !empty($specs)) {
        $rows = '';
        foreach ($specs as $k => $v) {
            if (is_array($v)) {
                $sk = $v['key'] ?? ($v[0] ?? '');
                $sv = $v['value'] ?? ($v[1] ?? '');
            } else {
                $sk = $k;
                $sv = $v;
            }
            if ($sk !== '' && $sv !== '') {
                $rows .= "<tr><th>" . escapeMeta((string)$sk) . "</th><td>" . escapeMeta((string)$sv) . "</td></tr>\n";
            }
        }
        if ($rows !== '') {
            $html .= "  <section><h2>Technical Specifications</h2><table><tbody>\n$rows</tbody></table></section>\n";
        }
    }

    if (!empty($relatedProducts)) {
        $relItems = '';
        foreach ($relatedProducts as $rp) {
            $rTitle = trim((string)($rp['title'] ?? ''));
            $rSlug = phpNormalize($rTitle);
            if ($rSlug === '') continue;
            $rPrice = isset($rp['price']) ? ' — &#8377;' . number_format((float)$rp['price'], 2, '.', '') : '';
            $relItems .= "    <li><a href=\"" . escapeMeta("$baseUrl/product/$rSlug") . "\">" . escapeMeta($rTitle) . "$rPrice</a></li>\n";
        }
        if ($relItems !== '') {
            $html .= "  <section><h2>Related " . escapeMeta($cat) . " Components</h2><ul>\n$relItems  </ul></section>\n";
        }
    }

    $html .= "  <section><h2>Delivery &amp; Returns</h2><p>Next-day delivery in Pune (411xxx). Express delivery across India in 2–5 business days. 5-day return policy.</p></section>\n"
        . "  <p><a href=\"" . escapeMeta($canonicalUrl) . "\">$name</a> | <a href=\"" . escapeMeta("$baseUrl/shop") . "\">Browse All Components</a></p>\n"
        . "</main>";
    return $html;
}

function buildBlogListSsrBody($baseUrl, $blogs) {
    $itemsHtml = '';
    foreach (array_slice($blogs, 0, 40) as $b) {
        $bSlug = trim((string)($b['slug'] ?? ''));
        $bTitle = trim((string)($b['title'] ?? ''));
        if ($bSlug === '' || $bTitle === '') continue;
        $bSummary = trim((string)($b['summary'] ?? ''));
        $summaryHtml = $bSummary !== '' ? ' — ' . escapeMeta(substr($bSummary, 0, 140)) : '';
        $itemsHtml .= "    <li><a href=\"" . escapeMeta("$baseUrl/blog/$bSlug") . "\">" . escapeMeta($bTitle) . "</a>$summaryHtml</li>\n";
    }
    $listHtml = $itemsHtml !== '' ? "  <section><h2>Published Guides &amp; Tutorials</h2><ul>\n$itemsHtml  </ul></section>\n" : '';
    return "<main style=\"background:#09090b;color:#f4f4f5;font-family:system-ui,sans-serif;padding:24px;max-width:1100px;margin:0 auto;\">\n"
        . "  <nav><a href=\"" . escapeMeta("$baseUrl/") . "\">Home</a> | <a href=\"" . escapeMeta("$baseUrl/shop") . "\">Shop</a> | <a href=\"" . escapeMeta("$baseUrl/categories") . "\">Categories</a></nav>\n"
        . "  <h1>Tronix365 Engineering &amp; Tech Blog</h1>\n"
        . "  <p>Hardware tutorials, ESP32 &amp; Arduino guides, wiring schematics, and IoT project walkthroughs.</p>\n"
        . $listHtml
        . "</main>";
}

function buildBlogSsrBody($post, $baseUrl, $canonicalUrl) {
    $bTitle = escapeMeta($post['title'] ?? '');
    $bSummary = escapeMeta($post['summary'] ?? '');
    $bAuthor = escapeMeta($post['author_name'] ?? 'Tronix365 Team');
    $bCategory = escapeMeta($post['category'] ?? 'Tutorials');
    $rawContent = strip_tags((string)($post['content'] ?? ''));
    $cleanBody = escapeMeta(preg_replace('/\s+/', ' ', html_entity_decode($rawContent, ENT_QUOTES | ENT_HTML5, 'UTF-8')));
    $cleanBody = substr($cleanBody, 0, 4000);

    $componentsHtml = '';
    $components = $post['components_used'] ?? null;
    if (is_string($components)) {
        $components = json_decode($components, true);
    }
    if (is_array($components) && !empty($components)) {
        $compLinks = '';
        foreach ($components as $comp) {
            $cName = trim((string)($comp['name'] ?? ($comp['title'] ?? '')));
            if ($cName === '') continue;
            $cSlug = !empty($comp['slug']) ? trim((string)$comp['slug']) : phpNormalize($cName);
            $compLinks .= "    <li><a href=\"" . escapeMeta("$baseUrl/product/$cSlug") . "\">" . escapeMeta($cName) . "</a></li>\n";
        }
        if ($compLinks !== '') {
            $componentsHtml = "  <section><h2>Components Used in This Guide</h2><ul>\n$compLinks  </ul></section>\n";
        }
    }

    return "<main style=\"background:#09090b;color:#f4f4f5;font-family:system-ui,sans-serif;padding:24px;max-width:960px;margin:0 auto;\">\n"
        . "  <nav aria-label=\"Breadcrumb\"><a href=\"" . escapeMeta("$baseUrl/") . "\">Home</a> &gt; <a href=\"" . escapeMeta("$baseUrl/blogs") . "\">Blogs</a> &gt; <span>$bTitle</span></nav>\n"
        . "  <article>\n"
        . "    <h1>$bTitle</h1>\n"
        . "    <p><strong>Category:</strong> $bCategory | <strong>Author:</strong> $bAuthor</p>\n"
        . ($bSummary !== '' ? "    <p>$bSummary</p>\n" : '')
        . ($cleanBody !== '' ? "    <div><p>$cleanBody</p></div>\n" : '')
        . $componentsHtml
        . "  </article>\n"
        . "  <p><a href=\"" . escapeMeta($canonicalUrl) . "\">$bTitle</a> | <a href=\"" . escapeMeta("$baseUrl/shop") . "\">Shop Electronic Components</a></p>\n"
        . "</main>";
}

function buildGalleryPhotoUrl($baseUrl, $canonicalUrl, $gallerySession, $photo) {
    $sSlug = '';
    if (is_array($gallerySession)) {
        $sSlug = trim((string)($gallerySession['slug'] ?? ''));
        if ($sSlug === '' && !empty($gallerySession['id'])) {
            $sSlug = (string)$gallerySession['id'];
        }
    }
    $photoId = is_array($photo) ? trim((string)($photo['id'] ?? '')) : '';
    $queryParts = [];
    if ($sSlug !== '') {
        $queryParts[] = 'session=' . rawurlencode($sSlug);
    }
    if ($photoId !== '') {
        $queryParts[] = 'photo=' . rawurlencode($photoId);
    }
    return !empty($queryParts) ? "$baseUrl/gallery?" . implode('&', $queryParts) : $canonicalUrl;
}

function buildGallerySsrBody($gallerySession, $baseUrl, $apiUrl, $canonicalUrl, $fallbackTitle, $fallbackDescription) {
    $sTitle = is_array($gallerySession) ? plainTextMeta($gallerySession['title'] ?? '') : '';
    if ($sTitle === '') {
        $sTitle = $fallbackTitle;
    }
    $sSubtitle = is_array($gallerySession) ? plainTextMeta($gallerySession['subtitle'] ?? '') : '';
    if ($sSubtitle === '') {
        $sSubtitle = $fallbackDescription;
    }
    $sCategory = is_array($gallerySession) ? plainTextMeta($gallerySession['category'] ?? '') : '';
    $photos = (is_array($gallerySession) && is_array($gallerySession['photos'] ?? null))
        ? $gallerySession['photos']
        : [];

    $figuresHtml = '';
    $index = 0;
    foreach ($photos as $gp) {
        if (!is_array($gp)) continue;
        $resolvedImg = resolveFeedImageUrl($gp['url'] ?? '', $apiUrl);
        if (!$resolvedImg) continue;
        $index++;
        $caption = plainTextMeta($gp['caption'] ?? '');
        $maker = plainTextMeta($gp['maker_name'] ?? '');
        $tag = plainTextMeta($gp['tag'] ?? '');
        $altText = $caption !== '' ? $caption : "$sTitle — Build $index";
        $photoUrl = buildGalleryPhotoUrl($baseUrl, $canonicalUrl, $gallerySession, $gp);

        $metaBits = [];
        if ($maker !== '') {
            $metaBits[] = 'by ' . escapeMeta($maker);
        }
        if ($tag !== '') {
            $metaBits[] = escapeMeta($tag);
        }
        $captionLine = escapeMeta($altText);
        if (!empty($metaBits)) {
            $captionLine .= ' (' . implode(' · ', $metaBits) . ')';
        }

        $figuresHtml .= "      <figure style=\"margin:0 0 18px;\">\n"
            . "        <a href=\"" . escapeMeta($photoUrl) . "\"><img src=\"" . escapeMeta($resolvedImg) . "\" alt=\"" . escapeMeta($altText) . "\" loading=\"lazy\" /></a>\n"
            . "        <figcaption><a href=\"" . escapeMeta($photoUrl) . "\">$captionLine</a></figcaption>\n"
            . "      </figure>\n";
    }

    $gallerySection = $figuresHtml !== ''
        ? "  <section aria-label=\"" . escapeMeta($sTitle) . "\">\n    <h2>Community Hardware Showcase ($index Photos)</h2>\n$figuresHtml  </section>\n"
        : "  <section><p>Community build photos will be published here soon.</p></section>\n";

    $categoryLine = $sCategory !== '' ? "<p><strong>Category:</strong> " . escapeMeta($sCategory) . "</p>\n  " : '';

    return "<main style=\"background:#09090b;color:#f4f4f5;font-family:system-ui,sans-serif;padding:24px;max-width:1100px;margin:0 auto;\">\n"
        . "  <nav aria-label=\"Breadcrumb\"><a href=\"" . escapeMeta("$baseUrl/") . "\">Home</a> &gt; <span>Community Gallery</span></nav>\n"
        . "  <h1>" . escapeMeta($sTitle) . "</h1>\n"
        . "  $categoryLine<p>" . escapeMeta($sSubtitle) . "</p>\n"
        . $gallerySection
        . "  <p><a href=\"" . escapeMeta($canonicalUrl) . "\">" . escapeMeta($sTitle) . "</a> | <a href=\"" . escapeMeta("$baseUrl/shop") . "\">Shop Electronic Components</a> | <a href=\"" . escapeMeta("$baseUrl/blogs") . "\">Engineering Blog</a></p>\n"
        . "</main>";
}

function loadFastSsrProducts($pdo) {
    if ($pdo) {
        try {
            $stmt = $pdo->query("SELECT title, category, price, stock FROM products WHERE COALESCE(is_price_pending, FALSE) = FALSE AND price > 0 ORDER BY id DESC LIMIT 120");
            $rows = $stmt->fetchAll();
            if (is_array($rows) && !empty($rows)) {
                return $rows;
            }
        } catch (Throwable $e) {
            // Fall through to fast disk JSON
        }
    }
    $jsonPath = __DIR__ . '/products_metadata.json';
    if (file_exists($jsonPath)) {
        $data = json_decode(file_get_contents($jsonPath), true);
        if (is_array($data)) {
            return $data;
        }
    }
    return [];
}

function buildCatalogSsrBody($heading, $summary, $baseUrl, $products, $categorySlugFilter = null) {
    $itemsHtml = '';
    $count = 0;
    foreach ($products as $p) {
        $pTitle = trim((string)($p['title'] ?? ''));
        if ($pTitle === '') continue;
        $pCat = trim((string)($p['category'] ?? ''));
        if ($categorySlugFilter !== null && phpNormalize($pCat) !== $categorySlugFilter) {
            continue;
        }
        $slug = phpNormalize($pTitle);
        if ($slug === '') continue;
        $price = isset($p['price']) ? number_format((float)$p['price'], 2, '.', '') : '';
        $priceStr = $price !== '' ? " — &#8377;$price" : '';
        $itemsHtml .= "    <li><a href=\"" . escapeMeta("$baseUrl/product/$slug") . "\">" . escapeMeta($pTitle) . "$priceStr</a></li>\n";
        $count++;
        if ($count >= 48) break;
    }

    $listBlock = $itemsHtml !== '' ? "  <section><h2>Products</h2><ul>\n$itemsHtml  </ul></section>\n" : "";
    return "<main style=\"background:#09090b;color:#f4f4f5;font-family:system-ui,sans-serif;padding:24px;max-width:1100px;margin:0 auto;\">\n"
        . "  <nav><a href=\"" . escapeMeta("$baseUrl/") . "\">Home</a> | <a href=\"" . escapeMeta("$baseUrl/shop") . "\">Shop</a> | <a href=\"" . escapeMeta("$baseUrl/categories") . "\">Categories</a> | <a href=\"" . escapeMeta("$baseUrl/blogs") . "\">Blogs</a></nav>\n"
        . "  <h1>" . escapeMeta($heading) . "</h1>\n"
        . "  <p>" . escapeMeta($summary) . "</p>\n"
        . $listBlock
        . "</main>";
}

// Helper to decode HTML entities and normalize plain text (safe for JSON-LD and single-pass escaping)
function plainTextMeta($text) {
    $clean = strip_tags(trim((string)$text));
    // Decode up to two passes to clean legacy double-encoded entities like &amp;amp;
    $clean = html_entity_decode($clean, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $clean = html_entity_decode($clean, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    return preg_replace('/\s+/', ' ', trim($clean));
}

// Helper to sanitize text for raw HTML SSR blocks (single-pass escape)
function escapeMeta($text) {
    return htmlspecialchars(plainTextMeta($text), ENT_QUOTES, 'UTF-8');
}

// Dynamic fallback description generator
function phpGenerateDescription($title, $category) {
    $voltage = '';
    if (preg_match('/(\d+(?:\.\d+)?)\s*[Vv]\b/', $title, $matches)) {
        $voltage = $matches[0];
    }
    
    $voltageStr = $voltage ? "operating at a stable $voltage" : "with standard operating voltage";
    $cat = $category ? $category : "Electronics";
    
    $desc = "The " . $title . " is a professional-grade " . strtolower($cat) . " component $voltageStr, designed for reliable and high-performance electronics prototyping.";
    
    if ($cat === "Development Boards") {
        $desc .= " Ideal for custom IoT systems, microcontroller programming, and smart home automation projects.";
    } elseif ($cat === "Sensors") {
        $desc .= " Perfect for real-time environment monitoring, telemetry collection, and robotic sensory inputs.";
    } elseif ($cat === "Modules") {
        $desc .= " Engineered for clean breadboard integration, wireless communication routing, or device expansion setups.";
    } else {
        $desc .= " Perfect for student learning labs, custom PCB designs, and advanced DIY electronics experiments.";
    }
    
    return $desc;
}

// 2. Legacy Route Redirects
if ($path === 'products') {
    header("HTTP/1.1 301 Moved Permanently");
    header("Location: $baseUrl/shop");
    exit;
}
if (preg_match('/^products\/(.+)$/', $path, $legacyMatch)) {
    header("HTTP/1.1 301 Moved Permanently");
    header("Location: $baseUrl/product/" . $legacyMatch[1]);
    exit;
}

// 3. Route Matching
if (preg_match('/^product\/([^\/]+)$/', $path, $matches)) {
    // Product Page
    $slugOrId = trim(rawurldecode($matches[1]));
    $isId = ctype_digit($slugOrId);
    
    // Known legacy Google-indexed product URL aliases -> 301 redirect to active canonical product slugs
    $legacyAliases = [
        'oled-display-module' => '0-96-inch-i2ciic-4-pin-oled-display-module-white',
        'toy-motor' => 'dc3-6v-diy-toy-motor',
        'original-esp32-wroom-32d-n4-module-4mb-flash-wifi-ble-espressif' => 'esp32-wroom-32d-n4',
        'espressif-esp32-wrover-e-n16r8-wireless-module-wifi-bluetooth-16mb-flash' => 'esp32-wrover-e-n16r8',
        'sensirion-sen66-sin-t-environmental-sensor-module-co-air-quality-sensor-i2c' => 'sen66-environmental-sensor-module',
        'dfrobot-gravity-i2c-oxygen-sensor-module' => 'sen0322-oxygen-sensor',
        'espressif-esp32-c3-mini-1-n4-wifi-bluetooth-5-module-4mb-flash-pcb-antenna' => 'esp32-c3-mini-1-n4',
    ];
    $aliasKey = strtolower($slugOrId);
    if (isset($legacyAliases[$aliasKey])) {
        header("HTTP/1.1 301 Moved Permanently");
        header("Location: $baseUrl/product/" . $legacyAliases[$aliasKey]);
        exit;
    }
    
    $product = null;
    
    // 1. Direct query database (highly available, bypasses Render sleep)
    if ($pdo) {
        try {
            if ($isId) {
                $stmt = $pdo->prepare("SELECT * FROM products WHERE id = :id");
                $stmt->execute(['id' => $slugOrId]);
                $product = $stmt->fetch();
            } else {
                $stmt = $pdo->query("SELECT * FROM products");
                $allProds = $stmt->fetchAll();
                $target = phpNormalize($slugOrId);
                $targetLegacy = phpNormalizeLegacy($slugOrId);
                foreach ($allProds as $p) {
                    if (!empty($p['title']) && (phpNormalize($p['title']) === $target || phpNormalizeLegacy($p['title']) === $targetLegacy)) {
                        $product = $p;
                        break;
                    }
                    if (!empty($p['skv']) && strcasecmp($p['skv'], $slugOrId) === 0) {
                        $product = $p;
                        break;
                    }
                    if (!empty($p['sku']) && strcasecmp($p['sku'], $slugOrId) === 0) {
                        $product = $p;
                        break;
                    }
                }
            }
        } catch (Throwable $e) {
            $product = null;
        }
    }

    // 2. Fallback: Exact match in local metadata JSON
    $jsonData = null;
    if (!$product) {
        $jsonPath = __DIR__ . '/products_metadata.json';
        if (file_exists($jsonPath)) {
            $jsonData = json_decode(file_get_contents($jsonPath), true);
            if (is_array($jsonData)) {
                $target = phpNormalize($slugOrId);
                $targetLegacy = phpNormalizeLegacy($slugOrId);
                foreach ($jsonData as $item) {
                    if ($isId) {
                        if (isset($item['id']) && $item['id'] == $slugOrId) {
                            $product = $item;
                            break;
                        }
                    } else {
                        if (
                            (isset($item['slug']) && strcasecmp($item['slug'], $slugOrId) === 0)
                            || (!empty($item['title']) && (phpNormalize($item['title']) === $target || phpNormalizeLegacy($item['title']) === $targetLegacy))
                        ) {
                            $product = $item;
                            break;
                        }
                    }
                }
            }
        }
    }

    // 3. Fallback: Fetch live product from FastAPI backend before attempting fuzzy matching
    if (!$product) {
        $fetchUrl = $isId ? "$apiUrl/products/$slugOrId" : "$apiUrl/products/slug/" . rawurlencode($slugOrId);
        $response = fetchUrl($fetchUrl, 5.0);
        if ($response) {
            $product = json_decode($response, true);
        }
    }

    // 4. Last resort: Fuzzy keyword match in local metadata JSON for legacy URLs
    if (!$product && !$isId && is_array($jsonData)) {
        $terms = array_filter(explode('-', $slugOrId), function($t) { return strlen($t) >= 3; });
        if (!empty($terms)) {
            foreach ($jsonData as $item) {
                $itemSlug = $item['slug'] ?? '';
                $matchedCount = 0;
                foreach ($terms as $t) {
                    if (strpos($itemSlug, $t) !== false) {
                        $matchedCount++;
                    }
                }
                if ($matchedCount === count($terms)) {
                    $product = $item;
                    break;
                }
            }
        }
    }
    
    if ($product) {
        $canonicalSlug = phpNormalize($product['title']);
        // If accessed via numeric ID or unnormalized slug, 301 redirect to canonical slug
        if ($isId || $slugOrId !== $canonicalSlug) {
            header("HTTP/1.1 301 Moved Permanently");
            header("Location: $baseUrl/product/$canonicalSlug");
            exit;
        }
        $url = "$baseUrl/product/$canonicalSlug";
        $ogType = "product";
        $pName = plainTextMeta($product['title']);
        // Format title intelligently with Buy Online
        $title = "$pName | Buy Online | Tronix365";
        
        // Dynamic fallback description check
        $descRaw = (!empty($product['description']) && strlen(trim($product['description'])) >= 30) ? $product['description'] : phpGenerateDescription($pName, $product['category'] ?? 'Electronics');
        $descPlain = plainTextMeta($descRaw);
        $description = substr($descPlain, 0, 160);
        
        $rawImg = (string)($product['image'] ?? '');
        if (isPlaceholderImg($rawImg) && (strpos(strtolower($rawImg), 'localhost') === false && strpos(strtolower($rawImg), '127.0.0.1') === false)) {
            $image = $baseUrl . "/Tronix3650final_circular.png";
        } else if (trim($rawImg) === '') {
            $image = $baseUrl . "/Tronix3650final_circular.png";
        } else {
            // If image accidentally points to localhost/127.0.0.1, convert to public API URL
            if (strpos($rawImg, 'localhost') !== false || strpos($rawImg, '127.0.0.1') !== false) {
                $parsedImgPath = parse_url($rawImg, PHP_URL_PATH);
                $rawImg = $parsedImgPath ? "$apiUrl/" . ltrim($parsedImgPath, '/') : "$baseUrl/Tronix3650final_circular.png";
            }
            if (strpos($rawImg, 'http://res.cloudinary.com/') === 0) {
                $rawImg = 'https://' . substr($rawImg, strlen('http://'));
            }
            // Check if absolute URL or relative
            $image = (strpos($rawImg, 'http') === 0) ? $rawImg : "$apiUrl/" . ltrim($rawImg, '/');
            // Encode spaces to satisfy Schema.org URI validation
            $image = str_replace(' ', '%20', $image);
        }
        
        // Fetch reviews from database to build schema
        $reviews = [];
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT user_name, rating, comment FROM reviews WHERE product_id = :product_id");
                $stmt->execute(['product_id' => $product['id']]);
                $reviews = $stmt->fetchAll();
            } catch (Throwable $e) {
                $reviews = [];
            }
        }

        $ratingCount = count($reviews);
        $ratingSum = 0;
        $schemaReviews = [];
        foreach ($reviews as $rev) {
            $ratingSum += $rev['rating'];
            $schemaReviews[] = [
                "@type" => "Review",
                "author" => [
                    "@type" => "Person",
                    "name" => !empty($rev['user_name']) ? plainTextMeta($rev['user_name']) : "Verified Buyer"
                ],
                "reviewRating" => [
                    "@type" => "Rating",
                    "ratingValue" => $rev['rating'],
                    "bestRating" => 5,
                    "worstRating" => 1
                ],
                "reviewBody" => !empty($rev['comment']) ? plainTextMeta($rev['comment']) : "Excellent product, works perfectly."
            ];
        }

        // Build Schema.org Product JSON-LD matching Merchant Center XML feed ID & availability
        $catLabel = trim((string)($product['category'] ?? 'Electronics')) ?: 'Electronics';
        $catCode = strtoupper(substr(preg_replace('/[^A-Za-z]/', '', $catLabel), 0, 3) ?: 'MSC');
        $rawSku = trim((string)($product['skv'] ?? ($product['sku'] ?? '')));
        $sku = $rawSku !== '' ? $rawSku : "TRX-{$catCode}-" . ($product['id'] ?? '');
        $effectiveStock = !empty($product['tower_order_only']) ? 0 : max(0, (int)($product['stock'] ?? 0));
        $stockStatus = ($effectiveStock > 0) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock";
        
        $productSchema = [
            "@context" => "https://schema.org",
            "@type" => "Product",
            "name" => $pName,
            "description" => $descPlain,
            "category" => plainTextMeta($catLabel),
            "sku" => $sku,
            "brand" => [
                "@type" => "Brand",
                "name" => "Tronix365"
            ],
            "offers" => [
                "@type" => "Offer",
                "url" => $url,
                "priceCurrency" => "INR",
                "price" => $product['price'],
                "priceValidUntil" => date('Y-m-d', strtotime('+1 year')),
                "validFrom" => "2026-01-01",
                "itemCondition" => "https://schema.org/NewCondition",
                "availability" => $stockStatus,
                "shippingDetails" => [
                    [
                        "@type" => "OfferShippingDetails",
                        "shippingRate" => [
                            "@type" => "MonetaryAmount",
                            "value" => 49,
                            "currency" => "INR"
                        ],
                        "shippingDestination" => [
                            "@type" => "DefinedRegion",
                            "addressCountry" => "IN",
                            "addressRegion" => "Maharashtra",
                            "postalCodeRange" => [
                                "@type" => "PostalCodeRangeSpecification",
                                "postalCodeBegin" => "411001",
                                "postalCodeEnd" => "411099"
                            ]
                        ],
                        "deliveryTime" => [
                            "@type" => "ShippingDeliveryTime",
                            "handlingTime" => [
                                "@type" => "QuantitativeValue",
                                "minValue" => 0,
                                "maxValue" => 0,
                                "unitCode" => "DAY"
                            ],
                            "transitTime" => [
                                "@type" => "QuantitativeValue",
                                "minValue" => 0,
                                "maxValue" => 1,
                                "unitCode" => "DAY"
                            ]
                        ]
                    ],
                    [
                        "@type" => "OfferShippingDetails",
                        "shippingRate" => [
                            "@type" => "MonetaryAmount",
                            "value" => 69,
                            "currency" => "INR"
                        ],
                        "shippingDestination" => [
                            "@type" => "DefinedRegion",
                            "addressCountry" => "IN"
                        ],
                        "deliveryTime" => [
                            "@type" => "ShippingDeliveryTime",
                            "handlingTime" => [
                                "@type" => "QuantitativeValue",
                                "minValue" => 0,
                                "maxValue" => 1,
                                "unitCode" => "DAY"
                            ],
                            "transitTime" => [
                                "@type" => "QuantitativeValue",
                                "minValue" => 2,
                                "maxValue" => 5,
                                "unitCode" => "DAY"
                            ]
                        ]
                    ]
                ],
                "hasMerchantReturnPolicy" => [
                    "@type" => "MerchantReturnPolicy",
                    "applicableCountry" => "IN",
                    "returnPolicyCategory" => "https://schema.org/MerchantReturnFiniteReturnWindow",
                    "merchantReturnDays" => 5,
                    "returnMethod" => "https://schema.org/ReturnByMail",
                    "returnFees" => "https://schema.org/ReturnShippingFees",
                    "returnShippingFeesAmount" => [
                        "@type" => "MonetaryAmount",
                        "value" => 69,
                        "currency" => "INR"
                    ]
                ]
            ]
        ];

        // Include aggregateRating and review only when real verified customer reviews exist
        if ($ratingCount > 0) {
            $averageRating = round($ratingSum / $ratingCount, 1);
            $productSchema["aggregateRating"] = [
                "@type" => "AggregateRating",
                "ratingValue" => $averageRating,
                "reviewCount" => $ratingCount,
                "bestRating" => "5",
                "worstRating" => "1"
            ];
            $productSchema["review"] = $schemaReviews;
        }

        // Always include image (using fallback store logo if placeholder) to comply with Google Search rules
        $productSchema["image"] = $image;
        
        // Build BreadcrumbList JSON-LD
        $breadcrumbSchema = [
            "@context" => "https://schema.org",
            "@type" => "BreadcrumbList",
            "itemListElement" => [
                [
                    "@type" => "ListItem",
                    "position" => 1,
                    "name" => "Home",
                    "item" => "$baseUrl/"
                ],
                [
                    "@type" => "ListItem",
                    "position" => 2,
                    "name" => plainTextMeta($catLabel),
                    "item" => "$baseUrl/category/" . phpNormalize($catLabel)
                ],
                [
                    "@type" => "ListItem",
                    "position" => 3,
                    "name" => $pName,
                    "item" => $url
                ]
            ]
        ];
        
        $extraHead .= "\n<script type=\"application/ld+json\">" . json_encode($productSchema) . "</script>";
        $extraHead .= "\n<script type=\"application/ld+json\">" . json_encode($breadcrumbSchema) . "</script>";
        $relatedProducts = loadRelatedSsrProducts($pdo, $product['category'] ?? '', $product['id'] ?? 0, 6);
        $ssrBody = buildProductSsrBody($product, $baseUrl, $url, $image, $descRaw, $sku, $relatedProducts);
    } else {
        // Product Not Found -> True HTTP 404 status (prevents Soft 404 in Search Console)
        http_response_code(404);
        $title = "Product Not Found | Tronix365";
        $description = "The requested electronic component could not be found or has been discontinued at Tronix365.";
        $robotsDirective = "noindex, follow";
        $includeCanonical = false;
        $ssrBody = "<main style=\"background:#09090b;color:#f4f4f5;font-family:system-ui,sans-serif;padding:24px;max-width:900px;margin:0 auto;\"><h1>Product Not Found</h1><p>" . escapeMeta($description) . "</p><p><a href=\"" . escapeMeta("$baseUrl/shop") . "\">Browse All Products</a></p></main>";
    }
} else if (preg_match('/^category\/([^\/]+)$/', $path, $matches)) {
    // Category Page
    $rawCatParam = trim(rawurldecode($matches[1]));
    $catSlug = phpNormalize($rawCatParam);
    if ($catSlug !== '' && $rawCatParam !== $catSlug) {
        header("HTTP/1.1 301 Moved Permanently");
        header("Location: $baseUrl/category/$catSlug");
        exit;
    }
    if ($catSlug === '') {
        http_response_code(404);
        $title = "Category Not Found | Tronix365";
        $description = "The requested component category could not be found at Tronix365.";
        $robotsDirective = "noindex, follow";
        $includeCanonical = false;
        $ssrBody = "<main style=\"background:#09090b;color:#f4f4f5;font-family:system-ui,sans-serif;padding:24px;max-width:900px;margin:0 auto;\"><h1>Category Not Found</h1><p><a href=\"" . escapeMeta("$baseUrl/categories") . "\">Browse Categories</a></p></main>";
    } else {
        $url = "$baseUrl/category/$catSlug";
    $categorySeo = [
        'sensors' => [
            'title' => 'Electronic Sensors - Ultrasonic, Temperature, IR Sensors',
            'desc' => 'Shop high-quality ultrasonic, temperature, humidity, IR, and obstacle sensors for your microcontrollers. Best prices in India with fast delivery.',
            'faqs' => [
                ['q' => 'What are sensors in electronics?', 'a' => 'Sensors are devices that detect changes in the physical environment (like temperature, distance, light, motion) and convert them into electrical signals that microcontrollers like Arduino can read.'],
                ['q' => 'Can I use these sensors with ESP32 or Raspberry Pi?', 'a' => 'Yes, most sensors are compatible with Arduino, ESP32, ESP8266, and Raspberry Pi operating at 3.3V or 5V.']
            ]
        ],
        'development-boards' => [
            'title' => 'Microcontroller & Development Boards - Arduino, Raspberry Pi',
            'desc' => 'Get authentic Arduino Uno, Raspberry Pi, and other microcontroller development boards. Perfect for students, developers, and electronics hobbyists.',
            'faqs' => [
                ['q' => 'What is the difference between Arduino and Raspberry Pi?', 'a' => 'Arduino is a microcontroller board designed for executing simple code and interacting with sensors directly. Raspberry Pi is a full single-board computer running an OS, suitable for heavy computations and IoT projects.']
            ]
        ],
        'modules' => [
            'title' => 'Electronic Modules & IoT Boards - WiFi, Bluetooth, Relay',
            'desc' => 'Buy high-performance ESP32 development boards, NodeMCU ESP8266, and WiFi modules for IoT and smart home projects at Tronix365.',
            'faqs' => [
                ['q' => 'Does the ESP32 board support Bluetooth and WiFi?', 'a' => 'Yes, ESP32 has integrated Wi-Fi and Bluetooth capabilities, making it ideal for remote monitoring and IoT applications.']
            ]
        ],
        'motors' => [
            'title' => 'Robotics Parts & Motors - Servos, Gear Motors, Steppers',
            'desc' => 'Explore robotics components, SG90 servo motor, DC gear motor, and accessories. Build your next robotic arm or rover with Tronix365.',
            'faqs' => [
                ['q' => 'What is an SG90 servo motor?', 'a' => 'The SG90 is a lightweight micro-servo motor that rotates 180 degrees, commonly used in small RC planes, robotics, and servo control projects.']
            ]
        ],
        'battery' => [
            'title' => 'Li-Po & Lithium-Ion Rechargeable Batteries',
            'desc' => 'High capacity, safe lithium polymer (Li-Po) and lithium-ion batteries. Lightweight power solutions for drones, RC planes, and portable devices.',
            'faqs' => [
                ['q' => 'How do I safely charge Li-Po batteries?', 'a' => 'Always use a dedicated Li-Po balance charger and never leave batteries charging unattended.']
            ]
        ],
        'displays' => [
            'title' => 'IoT Display Modules - OLED, LCD, I2C Displays',
            'desc' => 'Discover essential electronics modules including OLED displays, I2C screens, and relay control boards. Easy interface with your smart projects.',
            'faqs' => [
                ['q' => 'How do I interface an OLED display with Arduino?', 'a' => 'Most OLED modules use the I2C interface (SDA/SCL pins) and can be programmed using libraries like Adafruit SSD1306 in the Arduino IDE.']
            ]
        ],
        'relays' => [
            'title' => 'Relay Modules & Switch Controllers',
            'desc' => 'Buy 1-channel, 2-channel, 4-channel, and 8-channel relay modules for Arduino, ESP32, and home automation IoT projects with fast shipping in India.',
            'faqs' => [
                ['q' => 'What is a relay module used for?', 'a' => 'Relay modules allow low-voltage microcontrollers like Arduino to safely switch high-voltage AC/DC appliances on and off.']
            ]
        ],
        'led' => [
            'title' => 'LEDs, Displays & Optoelectronics',
            'desc' => 'Shop RGB LEDs, LED matrices, indicator LEDs, and display drivers for electronic prototyping and hardware design at Tronix365.',
            'faqs' => []
        ],
        'wheels' => [
            'title' => 'Robotics Wheels, Chassis & Accessories',
            'desc' => 'High traction robot wheels, omni-wheels, motor couplings, and robot chassis components for RC cars and robotics competitions.',
            'faqs' => []
        ],
        'socket' => [
            'title' => 'IC Sockets, Headers & Breadboard Connectors',
            'desc' => 'DIP IC sockets, female headers, male pin headers, and prototyping socket hardware for custom PCB assembly.',
            'faqs' => []
        ],
        'connector' => [
            'title' => 'Electronic Connectors, JST & Terminal Blocks',
            'desc' => 'Shop JST connectors, screw terminal blocks, DC power jacks, and wire connectors for secure electronic connections.',
            'faqs' => []
        ],
        'keypad' => [
            'title' => 'Membrane Keypads & Matrix Switch Modules',
            'desc' => '4x4 matrix keypads, 3x4 membrane switches, and tactile push button modules for microcontroller user input.',
            'faqs' => []
        ],
        'switches' => [
            'title' => 'Tactile Switches, Toggle Switches & Push Buttons',
            'desc' => 'Micro switches, tactile push buttons, slide switches, and rocker power switches for electronic circuit designs.',
            'faqs' => []
        ],
        'cables' => [
            'title' => 'Jumper Wires, Ribbon Cables & USB Cables',
            'desc' => 'Male-to-male, male-to-female, female-to-female jumper wires, breadboard cables, and programming cables.',
            'faqs' => []
        ],
        'miscellaneous' => [
            'title' => 'Miscellaneous Electronics & Prototyping Parts',
            'desc' => 'Curated collection of essential maker components, passive parts, hardware accessories, and DIY electronics supplies.',
            'faqs' => []
        ],
        'other' => [
            'title' => 'Specialty Electronic Components & Hardware',
            'desc' => 'Unique components and specialized hardware modules for custom electronics builds and educational labs at Tronix365.',
            'faqs' => []
        ]
    ];
    
    if (isset($categorySeo[$catSlug])) {
        $catData = $categorySeo[$catSlug];
        $title = $catData['title'] . " | Tronix365";
        $description = $catData['desc'];
        
        if (!empty($catData['faqs'])) {
            $mainEntity = [];
            foreach ($catData['faqs'] as $faq) {
                $mainEntity[] = [
                    "@type" => "Question",
                    "name" => $faq['q'],
                    "acceptedAnswer" => [
                        "@type" => "Answer",
                        "text" => $faq['a']
                    ]
                ];
            }
            $faqSchema = [
                "@context" => "https://schema.org",
                "@type" => "FAQPage",
                "mainEntity" => $mainEntity
            ];
            $extraHead .= "\n<script type=\"application/ld+json\">" . json_encode($faqSchema) . "</script>";
        }
    } else {
        // Dynamic fallback for any unlisted category to prevent duplicate homepage metadata
        $catName = ucwords(str_replace('-', ' ', $catSlug));
        $title = "$catName - Electronic Components & Modules | Tronix365";
        $description = "Browse high-quality $catName components, electronic prototyping parts, and robotics hardware at Tronix365. Fast delivery across India.";
    }
    
    // Breadcrumbs Schema for Category Page
    $catBreadcrumb = [
        "@context" => "https://schema.org",
        "@type" => "BreadcrumbList",
        "itemListElement" => [
            [
                "@type" => "ListItem",
                "position" => 1,
                "name" => "Home",
                "item" => "$baseUrl/"
            ],
            [
                "@type" => "ListItem",
                "position" => 2,
                "name" => ucwords(str_replace('-', ' ', $catSlug)),
                "item" => $url
            ]
        ]
    ];
        $extraHead .= "\n<script type=\"application/ld+json\">" . json_encode($catBreadcrumb) . "</script>";
        $ssrCatHeading = isset($categorySeo[$catSlug]) ? $categorySeo[$catSlug]['title'] : ucwords(str_replace('-', ' ', $catSlug));
        $ssrBody = buildCatalogSsrBody($ssrCatHeading, $description, $baseUrl, loadFastSsrProducts($pdo), $catSlug);
    }
} else if ($path === 'shop') {
    $url = "$baseUrl/shop";
    $title = "Shop Electronic Components Online | Tronix365";
    $description = "Browse our full catalog of microcontrollers, IoT boards, sensors, motors, and robotics parts. Filter by category, price, and search term.";
    $ssrBody = buildCatalogSsrBody("Shop Electronic Components Online | Tronix365", $description, $baseUrl, loadFastSsrProducts($pdo));
} else if ($path === '' || $path === 'index.php') {
    $ssrBody = buildCatalogSsrBody("Tronix365 — Buy Electronic Components, Arduino, ESP32 & Sensors Online India", $description, $baseUrl, loadFastSsrProducts($pdo));
} else if ($path === 'categories') {
    $url = "$baseUrl/categories";
    $title = "Browse Components Categories | Tronix365";
    $description = "Find the perfect microcontrollers, development boards, sensors, and robotics parts for your project categorized for easy browsing.";
} else if ($path === 'gallery') {
    $url = "$baseUrl/gallery";
    $defaultGalleryTitle = "Community Builds & Hardware Gallery";
    $defaultGalleryDesc = "Explore custom electronics prototypes, robotics builds, and IoT hardware projects shared by the Tronix365 maker community.";
    $title = "$defaultGalleryTitle | Tronix365";
    $description = $defaultGalleryDesc;

    $gallerySession = loadPublishedGallerySession($pdo, $apiUrl);
    $sessionTitle = is_array($gallerySession) ? plainTextMeta($gallerySession['title'] ?? '') : '';
    $sessionSubtitle = is_array($gallerySession) ? plainTextMeta($gallerySession['subtitle'] ?? '') : '';

    if ($sessionTitle !== '') {
        $title = "$sessionTitle | Community Gallery | Tronix365";
    }
    if ($sessionSubtitle !== '') {
        $description = substr($sessionSubtitle, 0, 160);
    }

    $galleryPhotos = (is_array($gallerySession) && is_array($gallerySession['photos'] ?? null))
        ? $gallerySession['photos']
        : [];
    $firstGalleryImage = null;
    $imageObjects = [];
    $photoIdx = 0;

    foreach ($galleryPhotos as $gp) {
        if (!is_array($gp)) continue;
        $resolvedImg = resolveFeedImageUrl($gp['url'] ?? '', $apiUrl);
        if (!$resolvedImg) continue;
        if ($firstGalleryImage === null) {
            $firstGalleryImage = $resolvedImg;
            $image = $firstGalleryImage;
        }
        $photoIdx++;
        $cap = plainTextMeta($gp['caption'] ?? '');
        $maker = plainTextMeta($gp['maker_name'] ?? '');
        $imgName = $cap !== '' ? $cap : (($sessionTitle !== '' ? $sessionTitle : $defaultGalleryTitle) . " — Frame $photoIdx");
        $photoUrl = buildGalleryPhotoUrl($baseUrl, $url, $gallerySession, $gp);

        $imgObject = [
            "@type" => "ImageObject",
            "contentUrl" => $resolvedImg,
            "url" => $photoUrl,
            "name" => $imgName,
        ];
        if ($cap !== '') {
            $imgObject["caption"] = $cap;
        }
        if ($maker !== '') {
            $imgObject["creator"] = [
                "@type" => "Person",
                "name" => $maker,
            ];
        }
        $imageObjects[] = $imgObject;
    }

    $gallerySchema = [
        "@context" => "https://schema.org",
        "@type" => ["CollectionPage", "ImageGallery"],
        "name" => $sessionTitle !== '' ? $sessionTitle : $defaultGalleryTitle,
        "description" => $description,
        "url" => $url,
        "isPartOf" => [
            "@type" => "WebSite",
            "name" => "Tronix365",
            "url" => "$baseUrl/",
        ],
        "publisher" => [
            "@type" => "Organization",
            "name" => "Tronix365",
            "logo" => ["@type" => "ImageObject", "url" => "$baseUrl/Tronix3650final_circular.png"],
        ],
    ];
    if ($firstGalleryImage !== null) {
        $gallerySchema["primaryImageOfPage"] = [
            "@type" => "ImageObject",
            "url" => $firstGalleryImage,
        ];
    }
    if (!empty($imageObjects)) {
        $gallerySchema["associatedMedia"] = $imageObjects;
    }
    if (is_array($gallerySession) && !empty($gallerySession['updated_at'])) {
        $gallerySchema["dateModified"] = substr((string)$gallerySession['updated_at'], 0, 10);
    }

    $galleryBreadcrumb = [
        "@context" => "https://schema.org",
        "@type" => "BreadcrumbList",
        "itemListElement" => [
            ["@type" => "ListItem", "position" => 1, "name" => "Home", "item" => "$baseUrl/"],
            ["@type" => "ListItem", "position" => 2, "name" => "Community Gallery", "item" => $url],
        ],
    ];

    $extraHead .= "\n<script type=\"application/ld+json\">" . json_encode($gallerySchema, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG) . "</script>";
    $extraHead .= "\n<script type=\"application/ld+json\">" . json_encode($galleryBreadcrumb, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG) . "</script>";
    $ssrBody = buildGallerySsrBody($gallerySession, $baseUrl, $apiUrl, $url, $defaultGalleryTitle, $defaultGalleryDesc);
} else if ($path === 'tower-orders') {
    $url = "$baseUrl/tower-orders";
    $title = "Tower Order & On-Demand Sourcing | Tronix365";
    $description = "Place Tower Orders for high-volume, custom, or made-to-order industrial electronics. Directly connected with manufacturing plants.";
} else if ($path === 'blog') {
    header("HTTP/1.1 301 Moved Permanently");
    header("Location: $baseUrl/blogs");
    exit;
} else if ($path === 'blog/dashboard') {
    header("HTTP/1.1 301 Moved Permanently");
    header("Location: $baseUrl/blog-studio");
    exit;
} else if ($path === 'blogs') {
    $url = "$baseUrl/blogs";
    $title = "Engineering & Tech Blog | Hardware Tutorials & IoT Guides | Tronix365";
    $description = "Deep dive electronics tutorials, Raspberry Pi & ESP32 guides, circuit schematics, pinouts, and hardware reviews written by engineers at Tronix365.";
    $ssrBody = buildBlogListSsrBody($baseUrl, loadCatalogBlogs($pdo, $apiUrl));
} else if (preg_match('/^blog\/([a-zA-Z0-9_-]+)$/', $path, $matches)) {
    $blogSlug = $matches[1];
    $blogPost = null;
    if ($pdo) {
        try {
            $stmt = $pdo->prepare("SELECT * FROM blog_posts WHERE slug = :slug AND is_published = TRUE AND status = 'published' LIMIT 1");
            $stmt->execute(['slug' => $blogSlug]);
            $blogPost = $stmt->fetch();
        } catch (Throwable $e) {
            $blogPost = null;
        }
    }
    if (!$blogPost) {
        $blogRes = fetchUrl("$apiUrl/blogs/" . rawurlencode($blogSlug), 5.0);
        if ($blogRes) {
            $decodedBlog = json_decode($blogRes, true);
            if (is_array($decodedBlog) && !empty($decodedBlog['title'])) {
                $blogPost = $decodedBlog;
            }
        }
    }

    if ($blogPost) {
        $canonicalBlogSlug = trim((string)($blogPost['slug'] ?? $blogSlug));
        $url = "$baseUrl/blog/$canonicalBlogSlug";
        $ogType = "article";
        $rawBlogTitle = plainTextMeta($blogPost['meta_title'] ?: $blogPost['title']);
        $title = $rawBlogTitle . " | Tronix365";
        $rawBlogSummary = trim((string)($blogPost['meta_description'] ?: ($blogPost['summary'] ?? '')));
        if ($rawBlogSummary === '') {
            $rawBlogSummary = substr(plainTextMeta($blogPost['content'] ?? ''), 0, 160);
        }
        $description = substr(plainTextMeta($rawBlogSummary), 0, 160);
        $coverImg = resolveFeedImageUrl($blogPost['cover_image'] ?? '', $apiUrl);
        if ($coverImg) {
            $image = $coverImg;
        }

        $blogPlainTitle = plainTextMeta($blogPost['title']);
        $articleSchema = [
            "@context" => "https://schema.org",
            "@type" => "Article",
            "headline" => $blogPlainTitle,
            "description" => $description,
            "image" => $image,
            "mainEntityOfPage" => ["@type" => "WebPage", "@id" => $url],
            "author" => [
                "@type" => "Person",
                "name" => plainTextMeta($blogPost['author_name'] ?? 'Tronix365 Team')
            ],
            "publisher" => [
                "@type" => "Organization",
                "name" => "Tronix365",
                "logo" => ["@type" => "ImageObject", "url" => "$baseUrl/Tronix3650final_circular.png"]
            ]
        ];
        if (!empty($blogPost['created_at'])) {
            $articleSchema["datePublished"] = substr((string)$blogPost['created_at'], 0, 10);
        }
        if (!empty($blogPost['updated_at'])) {
            $articleSchema["dateModified"] = substr((string)$blogPost['updated_at'], 0, 10);
        }

        $blogBreadcrumb = [
            "@context" => "https://schema.org",
            "@type" => "BreadcrumbList",
            "itemListElement" => [
                ["@type" => "ListItem", "position" => 1, "name" => "Home", "item" => "$baseUrl/"],
                ["@type" => "ListItem", "position" => 2, "name" => "Blogs", "item" => "$baseUrl/blogs"],
                ["@type" => "ListItem", "position" => 3, "name" => $blogPlainTitle, "item" => $url],
            ]
        ];
        $extraHead .= "\n<script type=\"application/ld+json\">" . json_encode($articleSchema) . "</script>";
        $extraHead .= "\n<script type=\"application/ld+json\">" . json_encode($blogBreadcrumb) . "</script>";
        $ssrBody = buildBlogSsrBody($blogPost, $baseUrl, $url);
    } else {
        http_response_code(404);
        $title = "Article Not Found | Tronix365";
        $description = "The requested engineering article could not be found at Tronix365.";
        $robotsDirective = "noindex, follow";
        $includeCanonical = false;
        $ssrBody = "<main style=\"background:#09090b;color:#f4f4f5;font-family:system-ui,sans-serif;padding:24px;max-width:900px;margin:0 auto;\"><h1>Article Not Found</h1><p>" . escapeMeta($description) . "</p><p><a href=\"" . escapeMeta("$baseUrl/blogs") . "\">Browse All Guides</a></p></main>";
    }
} else if ($path === 'about') {
    $url = "$baseUrl/about";
    $title = "About Us | Tronix365";
    $description = "Learn about Tronix365, our mission, guaranteed quality, and expert technical support for electronics makers and hobbyists.";
} else if ($path === 'contact') {
    $url = "$baseUrl/contact";
    $title = "Contact Us | Tronix365";
    $description = "Get in touch with Tronix365 support for product questions, order help, and sales. Contact via email, phone, or live form.";
} else if ($path === 'terms') {
    $url = "$baseUrl/terms";
    $title = "Terms & Conditions | Tronix365";
    $description = "Read the terms and conditions for purchasing genuine electronic components and using the Tronix365 platform.";
} else if ($path === 'privacy') {
    $url = "$baseUrl/privacy";
    $title = "Privacy Policy | Tronix365";
    $description = "Review the privacy policy of Tronix365. We protect your personal data and ensure secure transactions.";
} else if ($path === 'return-refund') {
    $url = "$baseUrl/return-refund";
    $title = "Return & Refund Policy | Tronix365";
    $description = "Read the return and refund policy for genuine electronic components, development boards, and modules at Tronix365.";
} else if (preg_match('/^(cart|checkout|wishlist|dashboard|admin|login|signup|order|orders|invoice|payment|blog-studio|blogs\/studio)/', $path)) {
    // Block private / checkout / studio pages from search indexing
    $robotsDirective = "noindex, nofollow";
    $includeCanonical = false;
} else {
    // Unmatched route -> True HTTP 404 (prevents Soft 404 in Search Console & Merchant Center)
    http_response_code(404);
    $title = "Page Not Found | Tronix365";
    $description = "The requested page could not be found at Tronix365.";
    $robotsDirective = "noindex, follow";
    $includeCanonical = false;
    $ssrBody = "<main style=\"background:#09090b;color:#f4f4f5;font-family:system-ui,sans-serif;padding:24px;max-width:900px;margin:0 auto;\"><h1>Page Not Found</h1><p>" . escapeMeta($description) . "</p><p><a href=\"" . escapeMeta("$baseUrl/shop") . "\">Browse All Products</a></p></main>";
}

// 3. Load React build file index.html
$html = file_get_contents('index.html');

// 4. Strip default static tags from index.html so crawlers never see duplicate canonical/robots/meta tags
$stripPatterns = [
    '/<title>.*?<\/title>/is',
    '/<meta\s+name=["\']description["\'][^>]*>/i',
    '/<meta\s+name=["\']robots["\'][^>]*>/i',
    '/<link\s+rel=["\']canonical["\'][^>]*>/i',
    '/<meta\s+property=["\']og:(?:type|url|title|description|image)["\'][^>]*>/i',
    '/<meta\s+name=["\']twitter:(?:card|url|title|description|image)["\'][^>]*>/i',
];
$html = preg_replace($stripPatterns, '', $html);

$canonicalLine = $includeCanonical
    ? "\n  <link rel=\"canonical\" href=\"" . htmlspecialchars($url, ENT_QUOTES, 'UTF-8') . "\" />"
    : "";

// 5. Inject dynamic SEO tags
$metaReplacement = "
  <title>" . htmlspecialchars($title, ENT_QUOTES, 'UTF-8') . "</title>
  <meta name=\"description\" content=\"" . htmlspecialchars($description, ENT_QUOTES, 'UTF-8') . "\" />
  <meta name=\"robots\" content=\"" . htmlspecialchars($robotsDirective, ENT_QUOTES, 'UTF-8') . "\" />" . $canonicalLine . "
  
  <meta property=\"og:title\" content=\"" . htmlspecialchars($title, ENT_QUOTES, 'UTF-8') . "\" />
  <meta property=\"og:description\" content=\"" . htmlspecialchars($description, ENT_QUOTES, 'UTF-8') . "\" />
  <meta property=\"og:image\" content=\"" . htmlspecialchars($image, ENT_QUOTES, 'UTF-8') . "\" />
  <meta property=\"og:url\" content=\"" . htmlspecialchars($url, ENT_QUOTES, 'UTF-8') . "\" />
  <meta property=\"og:type\" content=\"" . htmlspecialchars($ogType, ENT_QUOTES, 'UTF-8') . "\" />
  
  <meta name=\"twitter:card\" content=\"summary_large_image\" />
  <meta name=\"twitter:url\" content=\"" . htmlspecialchars($url, ENT_QUOTES, 'UTF-8') . "\" />
  <meta name=\"twitter:title\" content=\"" . htmlspecialchars($title, ENT_QUOTES, 'UTF-8') . "\" />
  <meta name=\"twitter:description\" content=\"" . htmlspecialchars($description, ENT_QUOTES, 'UTF-8') . "\" />
  <meta name=\"twitter:image\" content=\"" . htmlspecialchars($image, ENT_QUOTES, 'UTF-8') . "\" />
" . $extraHead;

// Inject meta replacement inside head
$html = str_replace('<head>', "<head>" . $metaReplacement, $html);

// Inject semantic SSR fallback inside #root (replaced by React on mount)
if ($ssrBody !== '') {
    $html = str_replace('<div id="root"></div>', '<div id="root">' . $ssrBody . '</div>', $html);
}

// 6. Output modified HTML
echo $html;
?>
