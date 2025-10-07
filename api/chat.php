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
    case 'get_visitors':
        $site_id = $_GET['site_id'] ?? '';
        $sql = "SELECT v.*, c.id as chat_id, c.status as chat_status, 
                (SELECT message FROM messages WHERE chat_id = c.id ORDER BY sent_at DESC LIMIT 1) as last_message,
                (SELECT sent_at FROM messages WHERE chat_id = c.id ORDER BY sent_at DESC LIMIT 1) as last_message_time
                FROM visitors v 
                LEFT JOIN chats c ON v.id = c.visitor_id AND c.status IN ('waiting', 'active', 'ended')
                WHERE v.site_id = '$site_id' AND (v.status = 'online' OR c.status = 'ended')
                ORDER BY 
                    CASE c.status 
                        WHEN 'waiting' THEN 1
                        WHEN 'active' THEN 2
                        WHEN 'ended' THEN 3
                        ELSE 4
                    END,
                    v.last_seen DESC";
        
        $result = $conn->query($sql);
        $visitors = [];
        while ($row = $result->fetch_assoc()) {
            $visitors[] = $row;
        }
        echo json_encode(['success' => true, 'visitors' => $visitors]);
        break;
        
    case 'get_messages':
        $chat_id = $_GET['chat_id'] ?? '';
        $sql = "SELECT m.*, 
                CASE 
                    WHEN m.sender_type = 'visitor' THEN v.name
                    WHEN m.sender_type = 'agent' THEN u.name
                END as sender_name
                FROM messages m
                LEFT JOIN visitors v ON m.sender_type = 'visitor' AND m.sender_id = v.id
                LEFT JOIN users u ON m.sender_type = 'agent' AND m.sender_id = u.id
                WHERE m.chat_id = $chat_id
                ORDER BY m.sent_at ASC";
        
        $result = $conn->query($sql);
        $messages = [];
        while ($row = $result->fetch_assoc()) {
            $messages[] = $row;
        }
        echo json_encode(['success' => true, 'messages' => $messages]);
        break;
        
    case 'send_message':
        $data = json_decode(file_get_contents('php://input'), true);
        $chat_id = $data['chat_id'];
        $message = $conn->real_escape_string($data['message']);
        $sender_type = $data['sender_type'];
        $sender_id = $data['sender_id'];
        
        $sql = "INSERT INTO messages (chat_id, sender_type, sender_id, message) VALUES ($chat_id, '$sender_type', $sender_id, '$message')";
        
        if ($conn->query($sql)) {
            echo json_encode(['success' => true, 'message_id' => $conn->insert_id]);
        } else {
            echo json_encode(['success' => false, 'error' => 'Failed to send message']);
        }
        break;
        
    case 'start_chat':
        $data = json_decode(file_get_contents('php://input'), true);
        $site_id = $data['site_id'];
        $visitor_id = $conn->real_escape_string($data['visitor_id']);
        $name = $conn->real_escape_string($data['name'] ?? 'Anonymous');
        $ip = $_SERVER['REMOTE_ADDR'];
        $user_agent = $_SERVER['HTTP_USER_AGENT'];
        
        $sql = "INSERT INTO visitors (site_id, visitor_id, name, ip_address, user_agent) 
                VALUES ('$site_id', '$visitor_id', '$name', '$ip', '$user_agent')
                ON DUPLICATE KEY UPDATE last_seen = NOW(), status = 'online'";
        $conn->query($sql);
        
        $visitor_result = $conn->query("SELECT id FROM visitors WHERE site_id = '$site_id' AND visitor_id = '$visitor_id'");
        $visitor = $visitor_result->fetch_assoc();
        
        $sql = "INSERT INTO chats (site_id, visitor_id, status) VALUES ('$site_id', {$visitor['id']}, 'waiting')";
        $conn->query($sql);
        $chat_id = $conn->insert_id;
        
        echo json_encode(['success' => true, 'chat_id' => $chat_id, 'visitor_db_id' => $visitor['id']]);
        break;
        
    case 'widget_send':
        $data = json_decode(file_get_contents('php://input'), true);
        $chat_id = $data['chat_id'];
        $visitor_id = $data['visitor_id'];
        $message = $conn->real_escape_string($data['message']);
        
        $sql = "INSERT INTO messages (chat_id, sender_type, sender_id, message) VALUES ($chat_id, 'visitor', $visitor_id, '$message')";
        
        if ($conn->query($sql)) {
            echo json_encode(['success' => true]);
        } else {
            echo json_encode(['success' => false, 'error' => 'Failed to send message']);
        }
        break;
        
    case 'get_widget_messages':
        $chat_id = $_GET['chat_id'] ?? '';
        $sql = "SELECT * FROM messages WHERE chat_id = $chat_id ORDER BY sent_at ASC";
        
        $result = $conn->query($sql);
        $messages = [];
        while ($row = $result->fetch_assoc()) {
            $messages[] = $row;
        }
        echo json_encode(['success' => true, 'messages' => $messages]);
        break;
        
    case 'join_chat':
        $data = json_decode(file_get_contents('php://input'), true);
        $chat_id = $data['chat_id'];
        $agent_id = $data['agent_id'];
        
        $agent_result = $conn->query("SELECT name FROM users WHERE id = $agent_id");
        $agent = $agent_result->fetch_assoc();
        $agent_name = $agent['name'] ?? 'Agent';
        
        $sql = "UPDATE chats SET status = 'active', agent_id = $agent_id WHERE id = $chat_id";
        $conn->query($sql);
        
        $message = "$agent_name joined the conversation";
        $sql = "INSERT INTO messages (chat_id, sender_type, sender_id, message) VALUES ($chat_id, 'system', 0, '$message')";
        
        if ($conn->query($sql)) {
            echo json_encode(['success' => true]);
        } else {
            echo json_encode(['success' => false, 'error' => 'Failed to join chat']);
        }
        break;
        
    case 'end_chat':
        $data = json_decode(file_get_contents('php://input'), true);
        $chat_id = $data['chat_id'];
        $agent_id = $data['agent_id'];
        
        $agent_result = $conn->query("SELECT name FROM users WHERE id = $agent_id");
        $agent = $agent_result->fetch_assoc();
        $agent_name = $agent['name'] ?? 'Agent';
        
        $sql = "UPDATE chats SET status = 'ended', ended_at = NOW() WHERE id = $chat_id";
        if (!$conn->query($sql)) {
            echo json_encode(['success' => false, 'error' => 'Failed to update chat status']);
            break;
        }
        
        $message = "Chat ended by $agent_name";
        $sql = "INSERT INTO messages (chat_id, sender_type, sender_id, message) VALUES ($chat_id, 'system', 0, '$message')";
        
        if ($conn->query($sql)) {
            echo json_encode(['success' => true]);
        } else {
            echo json_encode(['success' => false, 'error' => 'Failed to add end message']);
        }
        break;
}

mysqli_close($conn);


?>