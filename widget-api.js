(function() {
    'use strict';
    
    const scriptTag = document.currentScript || document.querySelector('script[data-site]');
    const siteId = scriptTag ? scriptTag.getAttribute('data-site') : null;
    
    if (!siteId) {
        console.error('Socketly: Site ID not found');
        return;
    }

    const style = document.createElement('style');
    style.textContent = `
        @keyframes socketly-slide-up {
            from { transform: translateY(100%); opacity: 0; }
            to { transform: translateY(0); opacity: 1; }
        }
        @keyframes socketly-slide-down {
            from { transform: translateY(0); opacity: 1; }
            to { transform: translateY(100%); opacity: 0; }
        }
        .socketly-slide-up { animation: socketly-slide-up 0.3s ease-out; }
        .socketly-slide-down { animation: socketly-slide-down 0.3s ease-out; }
        .socketly-button:hover { transform: scale(1.05); }
        .socketly-button { transition: all 0.3s ease; }
    `;
    document.head.appendChild(style);

    const widgetHTML = `
        <div id="socketly-button" class="socketly-button" style="
            position: fixed;
            bottom: 20px;
            right: 20px;
            width: 60px;
            height: 60px;
            background: #00bcd4;
            border-radius: 50%;
            cursor: pointer;
            box-shadow: 0 4px 12px rgba(0,188,212,0.3);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 10000;
            border: none;
        ">
            <svg width="24" height="24" fill="white" viewBox="0 0 24 24">
                <path d="M20 2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h4l4 4 4-4h4c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/>
            </svg>
        </div>
        
        <div id="socketly-chat" style="
            position: fixed;
            bottom: 90px;
            right: 20px;
            width: 320px;
            height: 400px;
            background: white;
            border-radius: 12px;
            box-shadow: 0 8px 32px rgba(0,0,0,0.15);
            display: none;
            flex-direction: column;
            z-index: 10001;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            overflow: hidden;
        ">
            <div style="
                background: #00bcd4;
                color: white;
                padding: 16px;
                display: flex;
                justify-content: space-between;
                align-items: center;
            ">
                <h3 style="margin: 0; font-size: 16px; font-weight: 600;">Chat with us</h3>
                <button id="socketly-close" style="
                    background: none;
                    border: none;
                    color: white;
                    font-size: 20px;
                    cursor: pointer;
                    padding: 4px;
                    width: 28px;
                    height: 28px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border-radius: 4px;
                " onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='none'">×</button>
            </div>
            
            <div id="socketly-messages" style="
                flex: 1;
                padding: 16px;
                overflow-y: auto;
                background: #f8f9fa;
                max-height: 280px;
            "></div>
            
            <div style="
                padding: 16px;
                border-top: 1px solid #e9ecef;
                background: white;
            ">
                <div style="display: flex; gap: 8px;">
                    <input id="socketly-input" type="text" placeholder="Type your message..." style="
                        flex: 1;
                        background: #f8f9fa;
                        color: #333;
                        border: 1px solid #e9ecef;
                        padding: 10px 12px;
                        border-radius: 8px;
                        font-size: 14px;
                        outline: none;
                    " onfocus="this.style.borderColor='#00bcd4'" onblur="this.style.borderColor='#e9ecef'">
                    <button id="socketly-send" style="
                        background: #00bcd4;
                        color: white;
                        border: none;
                        padding: 10px 16px;
                        border-radius: 8px;
                        font-size: 14px;
                        font-weight: 500;
                        cursor: pointer;
                    " onmouseover="this.style.background='#00acc1'" onmouseout="this.style.background='#00bcd4'">Send</button>
                </div>
            </div>
        </div>
    `;

    document.body.insertAdjacentHTML('beforeend', widgetHTML);

    class SocketlyWidget {
        constructor() {
            this.isOpen = false;
            this.chatId = null;
            this.visitorId = this.generateVisitorId();
            this.visitorDbId = null;
            this.apiBase = window.location.origin + '/sock/api/chat.php';
            this.init();
        }

        generateVisitorId() {
            let id = localStorage.getItem(`socketly-visitor-${siteId}`);
            if (!id) {
                id = 'visitor_' + Math.random().toString(36).substr(2, 9);
                localStorage.setItem(`socketly-visitor-${siteId}`, id);
            }
            return id;
        }

        async init() {
            this.button = document.getElementById('socketly-button');
            this.chat = document.getElementById('socketly-chat');
            this.close = document.getElementById('socketly-close');
            this.input = document.getElementById('socketly-input');
            this.send = document.getElementById('socketly-send');
            this.messages_el = document.getElementById('socketly-messages');

            if (!this.button || !this.chat) {
                console.error('Socketly: Widget elements not found');
                return;
            }

            this.bindEvents();
            await this.startChat();
            this.loadMessages();
            setInterval(() => this.loadMessages(), 3000);
        }

        bindEvents() {
            this.button.addEventListener('click', () => this.toggleChat());
            this.close.addEventListener('click', () => this.closeChat());
            this.send.addEventListener('click', () => this.sendMessage());
            this.input.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') this.sendMessage();
            });
        }

        async startChat() {
            try {
                const response = await fetch(this.apiBase + '?action=start_chat', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        site_id: siteId,
                        visitor_id: this.visitorId,
                        name: 'Anonymous Visitor'
                    })
                });

                const data = await response.json();
                if (data.success) {
                    this.chatId = data.chat_id;
                    this.visitorDbId = data.visitor_db_id;
                    console.log('Chat started:', this.chatId);
                }
            } catch (error) {
                console.error('Failed to start chat:', error);
            }
        }

        toggleChat() {
            this.isOpen ? this.closeChat() : this.openChat();
        }

        openChat() {
            this.chat.style.display = 'flex';
            this.chat.classList.remove('socketly-slide-down');
            this.chat.classList.add('socketly-slide-up');
            this.isOpen = true;
            setTimeout(() => this.input.focus(), 300);
        }

        closeChat() {
            this.chat.classList.remove('socketly-slide-up');
            this.chat.classList.add('socketly-slide-down');
            setTimeout(() => {
                this.chat.style.display = 'none';
                this.chat.classList.remove('socketly-slide-down');
            }, 300);
            this.isOpen = false;
        }

        async sendMessage() {
            const text = this.input.value.trim();
            if (!text || !this.chatId) return;

            this.send.disabled = true;
            this.send.textContent = 'Sending...';

            try {
                const response = await fetch(this.apiBase + '?action=widget_send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        chat_id: this.chatId,
                        visitor_id: this.visitorDbId,
                        message: text
                    })
                });

                const data = await response.json();
                if (data.success) {
                    this.input.value = '';
                    this.loadMessages();
                }
            } catch (error) {
                console.error('Failed to send message:', error);
            } finally {
                this.send.disabled = false;
                this.send.textContent = 'Send';
            }
        }

        async loadMessages() {
            if (!this.chatId) return;

            try {
                const response = await fetch(this.apiBase + `?action=get_widget_messages&chat_id=${this.chatId}`);
                const data = await response.json();

                if (data.success) {
                    this.renderMessages(data.messages);
                }
            } catch (error) {
                console.error('Failed to load messages:', error);
            }
        }

        renderMessages(messages) {
            this.messages_el.innerHTML = '';

            if (messages.length === 0) {
                this.messages_el.innerHTML = `
                    <div style="
                        display: flex;
                        align-items: flex-start;
                        gap: 8px;
                        margin-bottom: 12px;
                    ">
                        <div style="
                            width: 32px;
                            height: 32px;
                            background: #00bcd4;
                            border-radius: 50%;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            color: white;
                            font-size: 12px;
                            font-weight: 600;
                            flex-shrink: 0;
                        ">S</div>
                        <div style="
                            background: #e3f2fd;
                            color: #1976d2;
                            padding: 10px 12px;
                            border-radius: 12px;
                            max-width: 200px;
                            font-size: 14px;
                            line-height: 1.4;
                        ">Hello! How can we help you today?</div>
                    </div>
                `;
                return;
            }

            messages.forEach(message => {
                const isVisitor = message.sender_type === 'visitor';
                const messageEl = document.createElement('div');
                messageEl.style.cssText = `
                    display: flex;
                    align-items: flex-start;
                    gap: 8px;
                    margin-bottom: 12px;
                    ${isVisitor ? 'flex-direction: row-reverse;' : ''}
                `;

                messageEl.innerHTML = `
                    <div style="
                        width: 32px;
                        height: 32px;
                        background: ${isVisitor ? '#3b82f6' : '#00bcd4'};
                        border-radius: 50%;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        color: white;
                        font-size: 12px;
                        font-weight: 600;
                        flex-shrink: 0;
                    ">${isVisitor ? 'Y' : 'S'}</div>
                    <div style="
                        background: ${isVisitor ? '#3b82f6' : '#e3f2fd'};
                        color: ${isVisitor ? 'white' : '#1976d2'};
                        padding: 10px 12px;
                        border-radius: 12px;
                        max-width: 200px;
                        font-size: 14px;
                        line-height: 1.4;
                        word-wrap: break-word;
                    ">${this.escapeHtml(message.message)}</div>
                `;

                this.messages_el.appendChild(messageEl);
            });

            this.scrollToBottom();
        }

        escapeHtml(text) {
            const div = document.createElement('div');
            div.textContent = text;
            return div.innerHTML;
        }

        scrollToBottom() {
            this.messages_el.scrollTop = this.messages_el.scrollHeight;
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => new SocketlyWidget());
    } else {
        new SocketlyWidget();
    }
})();