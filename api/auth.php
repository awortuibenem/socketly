<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

require_once './config.php';

$action = $_GET['action'] ?? '';

switch ($action) {
    case 'register':
        $data = json_decode(file_get_contents('php://input'), true);
        $name = $conn->real_escape_string($data['name']);
        $email = $conn->real_escape_string($data['email']);
        $password = password_hash($data['password'], PASSWORD_DEFAULT);
        $site_id = 'site-' . substr(md5($email . time()), 0, 10);
        
        $sql = "INSERT INTO users (name, email, password, site_id) VALUES ('$name', '$email', '$password', '$site_id')";
        
        if ($conn->query($sql)) {
            $user_id = $conn->insert_id;
            $token = bin2hex(random_bytes(32));
            $expires = date('Y-m-d H:i:s', strtotime('+30 days'));
            
            $conn->query("INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES ($user_id, '$token', '$expires')");
            
            echo json_encode([
                'success' => true,
                'user' => ['id' => $user_id, 'name' => $name, 'email' => $email, 'site_id' => $site_id],
                'token' => $token
            ]);
        } else {
            echo json_encode(['success' => false, 'error' => 'Registration failed']);
        }
        break;
        
    case 'login':
        $data = json_decode(file_get_contents('php://input'), true);
        $email = $conn->real_escape_string($data['email']);
        $password = $data['password'];
        
        $result = $conn->query("SELECT * FROM users WHERE email = '$email' AND status = 'active'");
        
        if ($result->num_rows > 0) {
            $user = $result->fetch_assoc();
            if (password_verify($password, $user['password'])) {
                $token = bin2hex(random_bytes(32));
                $expires = date('Y-m-d H:i:s', strtotime('+30 days'));
                
                $conn->query("INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES ({$user['id']}, '$token', '$expires')");
                
                echo json_encode([
                    'success' => true,
                    'user' => ['id' => $user['id'], 'name' => $user['name'], 'email' => $user['email'], 'site_id' => $user['site_id']],
                    'token' => $token
                ]);
            } else {
                echo json_encode(['success' => false, 'error' => 'Invalid credentials']);
            }
        } else {
            echo json_encode(['success' => false, 'error' => 'User not found']);
        }
        break;
        
    case 'verify':
        $token = $_GET['token'] ?? '';
        $result = $conn->query("SELECT u.* FROM users u JOIN user_sessions s ON u.id = s.user_id WHERE s.session_token = '$token' AND s.expires_at > NOW()");
        
        if ($result->num_rows > 0) {
            $user = $result->fetch_assoc();
            echo json_encode([
                'success' => true,
                'user' => ['id' => $user['id'], 'name' => $user['name'], 'email' => $user['email'], 'site_id' => $user['site_id']]
            ]);
        } else {
            echo json_encode(['success' => false, 'error' => 'Invalid session']);
        }
        break;
}

mysqli_close($conn);
?>