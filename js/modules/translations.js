// translations.js
export const TRANSLATIONS = {
    zh: {
        common: {
            title: 'CALL ME',
            unregistered: '未绑定用户',
            success: '成功',
            failure: '失败',
            confirm: '确认',
            cancel: '取消',
            more: '更多',
            // UI-24：图标按钮的唯一可访问名称（关闭 ×、语言胶囊）
            close: '关闭',
            selectLanguage: '选择语言',
            // UI-14 A3：保存成功反馈（notification.show(msg, true) 会自动带成功音）
            saveSuccess: '设置已保存'
        },
        theme: {
            sectionTitle: '主题',
            // UI-14 B1：主题改「意象命名」（Human 拍板）。
            // 名字是**用户可见文案**，改它要同步 tools/theme-entry.mjs 的 golden 断言。
            bubble: '浮光絮语',
            list: '青笺行',
            clay: '粘土拟态',
            brutal: '野兽派'
        },
        // UI-14 A4：音效开关（首页 ⋯ 菜单）。历史页无菜单，只读 soundEnabled。
        sound: {
            on: '音效：开',
            off: '音效：关'
        },
        // UI-23c / UI-23d：界面设置（⋯ 菜单的对齐、编辑框的布局切换）。
        // 这里的文案都是**静态**的，走 data-i18n，切语言时自动重刷。
        ui: {
            sectionTitle: '界面',
            align: '按钮对齐',
            alignCenter: '居中',
            alignLeft: '左对齐',
            layout: '按钮布局',
            modeDefault: '默认',
            modeMinimal: '精简',
            layoutHint: '默认：首页每行 1 个按钮；精简：每行 2 个'
        },
        mainPage: {
            subtitle: '点击下方按钮，我会立即收到通知',
            bubble1: '快上线',
            bubble2: '补护盾',
            bubble3: '紧急情况',
            bubble4: '领奖品',
            countdownText: '请等待 {seconds} 秒后再试',
            cooldownMsg: '冷却中，{seconds}秒后可再次发送',
            sendingMsg: '正在发送通知…'
        },
        notification: {
            successMsg: '已发送！',
            errorMsg: '发送失败: {error}'
        },
        receipt: {
            sending: '发送中…',
            sent: '已发送，等待回执~',
            read: 'ok~收到啦👌',
            timeout: '可能不在线Q-Q',
            failed: '发送失败'
        },
        profile: {
            bindTitle: '绑定账号',
            editTitle: '编辑资料',
            nicknameLabel: '昵称',
            randomNickname: '随机昵称',
            nicknamePlaceholder: '输入你的昵称',
            saveBtn: '保存信息',
            avatarLabel: '选择头像',
            customButton: '自定义按钮',
            buttonTextPlaceholder: '按钮文字(最多{maxLength}字)',
            randomIcon: '随机图标',
            confirmReset: '确定要重置为默认按钮吗？',
            unset: '未设置'
        },
        // UI-24：按钮编辑器里原本写死中文的四处（按钮序号、新增、保存、恢复默认、
        // 上限提示）。序号/上限用 {index} / {count} 占位，由 utils.formatString 填。
        buttons: {
            add: '添加自定义按钮',
            save: '保存设置',
            reset: '恢复默认',
            maxCustom: '最多只能添加 {count} 个自定义按钮',
            indexLabel: '按钮 {index}',
            callLabel: '呼叫按钮 {index}'
        },
        time: {
            justNow: '刚刚',
            minutesAgo: '{minutes}分钟前',
            hoursMinutesAgo: '{hours}小时{minutes}分钟前',
            daysHoursAgo: '{days}天{hours}小时前',
            daysAgo: '{days}天前'
        },
        history: {
            title: '历史记录',
            pageTitle: '通知历史',
            backTitle: '返回',
            clearTitle: '清除记录',
            cleared: '历史记录已清除',
            sendFailedHint: '未送达，可稍后重试',
            empty: '暂无历史记录',
            timeFormat: 'YYYY年MM月DD日 HH:mm:ss',
            viewEntry: '查看通知历史',
            heatToggle: '通知热力图',
            heatCount: '{count} 条',
            heatLess: '少',
            heatMore: '多',
            heatSummary: '近 3 个月 · 共 {count} 条',
            unknownDate: '日期未知',
            tag: {
                pending: '未回执',
                read: '已回执',
                failed: '发送失败'
            }
        },
        introVideo: {
            entry: '看 30 秒介绍',
            title: '30 秒看懂 Call Me'
        },
        install: {
            entry: '安装到桌面',
            title: '安装到桌面',
            lead: '装到桌面后是独立窗口，离线也能打开，图标不再是一张网页截图。',
            step1: '点 Safari 底部的「分享」按钮',
            step2: '在列表里选「添加到主屏幕」',
            step3: '点右上角「添加」，回到桌面启动',
            note: '图标还是旧的？先删掉主屏上的旧图标，再从 Safari 重新添加一次 —— iOS 会缓存主屏图标，不删就不会更新。'
        },
        password: {
            title: '🔐 访问验证',
            label: '请输入访问密码',
            placeholder: '输入密码',
            hint: '提示：这只是防止误触的访问提示，任何能打开本页的人都能绕过它',
            verifyBtn: '验证',
            errorEmpty: '请输入密码',
            errorWrong: '密码错误，请重试'
        },
        onboarding: {
            skip: '跳过',
            next: '下一步',
            start: '开始使用'
        },
        icons: {
            bolt: '闪电',
            bell: '铃铛',
            'exclamation-triangle': '警告',
            'shield-alt': '护盾',
            fire: '火焰',
            clock: '时钟',
            running: '奔跑',
            heartbeat: '心跳',
            phone: '电话',
            'comment-dots': '消息',
            envelope: '邮件',
            bullhorn: '广播',
            'hand-paper': '举手',
            star: '星标',
            flag: '旗帜',
            gift: '礼物',
            'mug-hot': '热饮',
            utensils: '用餐'
        }
    },
    en: {
        common: {
            title: 'CALL ME',
            unregistered: 'Unregistered',
            success: 'Success',
            failure: 'Failure',
            confirm: 'Confirm',
            cancel: 'Cancel',
            more: 'More',
            close: 'Close',
            selectLanguage: 'Select language',
            saveSuccess: 'Settings saved'
        },
        theme: {
            sectionTitle: 'Theme',
            // B1：保留「光 / 纸笺」意象，不做字面直译。
            bubble: 'Gleam Whisper',
            list: 'Cyan Scroll',
            clay: 'Claymorphism',
            brutal: 'Neo-Brutalist'
        },
        sound: {
            on: 'Sound: On',
            off: 'Sound: Off'
        },
        ui: {
            sectionTitle: 'Layout',
            align: 'Button alignment',
            alignCenter: 'Center',
            alignLeft: 'Left',
            layout: 'Button layout',
            modeDefault: 'Default',
            modeMinimal: 'Compact',
            layoutHint: 'Default: 1 button per row; Compact: 2 per row'
        },
        mainPage: {
            subtitle: 'Click the button below to notify me immediately',
            bubble1: 'Get online',
            bubble2: 'Shield up',
            bubble3: 'Emergency',
            bubble4: 'Claim rewards',
            countdownText: 'Please wait {seconds} seconds',
            cooldownMsg: 'Cooldown, try again in {seconds}s',
            sendingMsg: 'Sending notification…'
        },
        notification: {
            successMsg: 'Sent！',
            errorMsg: 'Failed to send: {error}'
        },
        receipt: {
            sending: 'Sending…',
            sent: 'Sent, waiting for reply~',
            read: 'ok~Got it👌',
            timeout: 'Might be offline Q-Q',
            failed: 'Failed to send'
        },
        profile: {
            bindTitle: 'Bind Account',
            editTitle: 'Edit Profile',
            nicknameLabel: 'Nickname',
            randomNickname: 'Random nickname',
            nicknamePlaceholder: 'Enter your nickname',
            saveBtn: 'Save Profile',
            avatarLabel: 'Choose Avatar',
            customButton: 'Custom Button',
            buttonTextPlaceholder: 'Button text (max {maxLength} chars)',
            randomIcon: 'Random icon',
            confirmReset: 'Reset to default buttons?',
            unset: 'Not set'
        },
        buttons: {
            add: 'Add custom button',
            save: 'Save settings',
            reset: 'Restore defaults',
            maxCustom: 'Up to {count} custom buttons',
            indexLabel: 'Button {index}',
            callLabel: 'Call button {index}'
        },
        time: {
            justNow: 'just now',
            minutesAgo: '{minutes}min ago',
            hoursMinutesAgo: '{hours}h {minutes}min ago',
            daysHoursAgo: '{days}d {hours}h ago',
            daysAgo: '{days}d ago'
        },
        history: {
            title: 'History',
            pageTitle: 'Notification History',
            backTitle: 'Back',
            clearTitle: 'Clear records',
            cleared: 'History cleared',
            sendFailedHint: 'Not delivered — retry later',
            empty: 'No history records',
            timeFormat: 'MM/DD/YYYY HH:mm:ss',
            viewEntry: 'View notification history',
            heatToggle: 'Notification heatmap',
            heatCount: '{count} records',
            heatLess: 'Less',
            heatMore: 'More',
            heatSummary: 'Last 3 months · {count} total',
            unknownDate: 'Unknown date',
            tag: {
                pending: 'Unread',
                read: 'Read',
                failed: 'Failed'
            }
        },
        introVideo: {
            entry: 'Watch the 30s intro',
            title: 'Call Me in 30 seconds'
        },
        install: {
            entry: 'Install to home screen',
            title: 'Install to home screen',
            lead: 'Installed, it opens in its own window and still works offline — and the icon is a real icon, not a screenshot.',
            step1: 'Tap the Share button at the bottom of Safari',
            step2: 'Choose "Add to Home Screen"',
            step3: 'Tap "Add" at the top right, then launch it from the home screen',
            note: 'Icon still the old one? Delete the old home-screen icon and add it again — iOS caches home-screen icons.'
        },
        password: {
            title: '🔐 Access Verification',
            label: 'Please enter access password',
            placeholder: 'Enter password',
            hint: 'Note: this is only an access prompt to prevent accidental taps; anyone who can open this page can bypass it.',
            verifyBtn: 'Verify',
            errorEmpty: 'Please enter password',
            errorWrong: 'Incorrect password, please try again'
        },
        onboarding: {
            skip: 'Skip',
            next: 'Next',
            start: 'Start'
        },
        icons: {
            bolt: 'Lightning',
            bell: 'Bell',
            'exclamation-triangle': 'Warning',
            'shield-alt': 'Shield',
            fire: 'Fire',
            clock: 'Clock',
            running: 'Running',
            heartbeat: 'Heartbeat',
            phone: 'Phone',
            'comment-dots': 'Message',
            envelope: 'Email',
            bullhorn: 'Broadcast',
            'hand-paper': 'Raise Hand',
            star: 'Star',
            flag: 'Flag',
            gift: 'Gift',
            'mug-hot': 'Hot Drink',
            utensils: 'Meal'
        }
    },
    ja: {
        common: {
            title: 'コールミー',
            unregistered: '未登録ユーザー',
            success: '成功',
            failure: '失敗',
            confirm: '確認',
            cancel: 'キャンセル',
            more: 'もっと見る',
            close: '閉じる',
            selectLanguage: '言語を選択',
            saveSuccess: '設定を保存しました'
        },
        theme: {
            sectionTitle: 'テーマ',
            // B1：「浮光」（揺らめく光）／「青箋」（青い便箋）。
            bubble: '浮光の便り',
            list: '青箋の行',
            clay: 'クレイモルフィズム',
            brutal: 'ネオ・ブルータリスト'
        },
        sound: {
            on: '効果音：オン',
            off: '効果音：オフ'
        },
        ui: {
            sectionTitle: '表示',
            align: 'ボタンの配置',
            alignCenter: '中央',
            alignLeft: '左揃え',
            layout: 'ボタン配置',
            modeDefault: '標準',
            modeMinimal: 'シンプル',
            layoutHint: '標準：1行に1つ；シンプル：1行に2つ'
        },
        mainPage: {
            subtitle: '下のボタンをクリックすると、すぐに通知が届きます',
            bubble1: 'オンラインに',
            bubble2: 'シールド補充',
            bubble3: '緊急事態',
            bubble4: '報酬受取',
            countdownText: '{seconds}秒お待ちください',
            cooldownMsg: 'クールダウン中、{seconds}秒後に再試行',
            sendingMsg: '通知を送信中…'
        },
        notification: {
            successMsg: '送信しました！',
            errorMsg: '送信失敗: {error}'
        },
        receipt: {
            sending: '送信中…',
            sent: '送信済み、返信待ち~',
            read: 'ok~受け取った👌',
            timeout: 'オフラインかも Q-Q',
            failed: '送信失敗'
        },
        profile: {
            bindTitle: 'アカウント登録',
            editTitle: 'プロフィール編集',
            nicknameLabel: 'ニックネーム',
            randomNickname: 'ランダムなニックネーム',
            nicknamePlaceholder: 'ニックネームを入力',
            saveBtn: '情報を保存',
            avatarLabel: 'アバターを選択',
            customButton: 'カスタムボタン',
            buttonTextPlaceholder: 'ボタンテキスト(最大{maxLength}文字)',
            randomIcon: 'ランダムアイコン',
            confirmReset: 'デフォルトボタンにリセットしますか？',
            unset: '未設定'
        },
        buttons: {
            add: 'カスタムボタンを追加',
            save: '設定を保存',
            reset: 'デフォルトに戻す',
            maxCustom: 'カスタムボタンは最大 {count} 個まで',
            indexLabel: 'ボタン {index}',
            callLabel: '呼び出しボタン {index}'
        },
        time: {
            justNow: 'たった今',
            minutesAgo: '{minutes}分前',
            hoursMinutesAgo: '{hours}時間{minutes}分前',
            daysHoursAgo: '{days}日{hours}時間前',
            daysAgo: '{days}日前'
        },
        history: {
            title: '履歴',
            pageTitle: '通知履歴',
            backTitle: '戻る',
            clearTitle: '記録を消去',
            cleared: '履歴を消去しました',
            sendFailedHint: '未達です。後で再試行してください',
            empty: '履歴がありません',
            timeFormat: 'YYYY年MM月DD日 HH:mm:ss',
            viewEntry: '通知履歴を見る',
            heatToggle: '通知ヒートマップ',
            heatCount: '{count} 件',
            heatLess: '少',
            heatMore: '多',
            heatSummary: '過去 3 か月・計 {count} 件',
            unknownDate: '日付不明',
            tag: {
                pending: '未読',
                read: '既読',
                failed: '送信失敗'
            }
        },
        introVideo: {
            entry: '30秒の紹介を見る',
            title: '30秒でわかる Call Me'
        },
        install: {
            entry: 'ホーム画面に追加',
            title: 'ホーム画面に追加',
            lead: '追加すると独立したウィンドウで開き、オフラインでも使えます。アイコンもスクリーンショットではなく専用のものになります。',
            step1: 'Safari 下部の「共有」ボタンをタップ',
            step2: 'メニューから「ホーム画面に追加」を選ぶ',
            step3: '右上の「追加」をタップし、ホーム画面から起動',
            note: 'アイコンが古いまま？ ホーム画面の古いアイコンを削除してから、Safari でもう一度追加してください（iOS はアイコンをキャッシュします）。'
        },
        password: {
            title: '🔐 アクセス認証',
            label: 'アクセスメールワードを入力してください',
            placeholder: 'パスワードを入力',
            hint: 'ヒント：これは誤操作を防ぐための合図にすぎず、このページを開ける人は誰でも回避できます。',
            verifyBtn: '認証',
            errorEmpty: 'パスワードを入力してください',
            errorWrong: 'パスワードが間違っています。再度お試しください'
        },
        onboarding: {
            skip: 'スキップ',
            next: '次へ',
            start: '開始'
        },
        icons: {
            bolt: '雷',
            bell: 'ベル',
            'exclamation-triangle': '警告',
            'shield-alt': 'シールド',
            fire: '炎',
            clock: '時計',
            running: '走る',
            heartbeat: '鼓動',
            phone: '電話',
            'comment-dots': 'メッセージ',
            envelope: 'メール',
            bullhorn: '放送',
            'hand-paper': '挙手',
            star: 'スター',
            flag: '旗',
            gift: 'ギフト',
            'mug-hot': 'ホットドリンク',
            utensils: '食事'
        }
    },
    ko: {
        common: {
            title: '콜 미',
            unregistered: '미등록 사용자',
            success: '성공',
            failure: '실패',
            confirm: '확인',
            cancel: '취소',
            more: '더보기',
            close: '닫기',
            selectLanguage: '언어 선택',
            saveSuccess: '설정이 저장되었습니다'
        },
        theme: {
            sectionTitle: '테마',
            // B1：「잔물결 빛」（물결처럼 일렁이는 빛）／「푸른 전장（箋）」（푸른 편지지).
            bubble: '잔물결 빛',
            list: '푸른 전장',
            clay: '클레이모피즘',
            brutal: '네오 브루탈리스트'
        },
        sound: {
            on: '효과음: 켬',
            off: '효과음: 끔'
        },
        ui: {
            sectionTitle: '화면',
            align: '버튼 정렬',
            alignCenter: '가운데',
            alignLeft: '왼쪽',
            layout: '버튼 배치',
            modeDefault: '기본',
            modeMinimal: '간편',
            layoutHint: '기본: 한 줄에 1개 · 간편: 한 줄에 2개'
        },
        mainPage: {
            subtitle: '아래 버튼을 클릭하면 즉시 알림이 전송됩니다',
            bubble1: '빨리 접속',
            bubble2: '실드 충전',
            bubble3: '긴급 상황',
            bubble4: '보상 수령',
            countdownText: '{seconds}초 기다려 주세요',
            cooldownMsg: '쿨다운 중, {seconds}초 후 다시 시도',
            sendingMsg: '알림 전송 중…'
        },
        notification: {
            successMsg: '전송 완료！',
            errorMsg: '전송 실패: {error}'
        },
        receipt: {
            sending: '전송 중…',
            sent: '전송됨, 응답 대기~',
            read: 'ok~받았어👌',
            timeout: '오프라인일수도 Q-Q',
            failed: '전송 실패'
        },
        profile: {
            bindTitle: '계정 등록',
            editTitle: '프로필 수정',
            nicknameLabel: '닉네임',
            randomNickname: '랜덤 닉네임',
            nicknamePlaceholder: '닉네임을 입력하세요',
            saveBtn: '정보 저장',
            avatarLabel: '아바타 선택',
            customButton: '커스텀 버튼',
            buttonTextPlaceholder: '버튼 텍스트(최대 {maxLength}자)',
            randomIcon: '랜덤 아이콘',
            confirmReset: '기본 버튼으로 초기화하시겠습니까？',
            unset: '설정 안 함'
        },
        buttons: {
            add: '사용자 버튼 추가',
            save: '설정 저장',
            reset: '기본값 복원',
            maxCustom: '사용자 버튼은 최대 {count}개까지',
            indexLabel: '버튼 {index}',
            callLabel: '호출 버튼 {index}'
        },
        time: {
            justNow: '방금',
            minutesAgo: '{minutes}분 전',
            hoursMinutesAgo: '{hours}시간 {minutes}분 전',
            daysHoursAgo: '{days}일 {hours}시간 전',
            daysAgo: '{days}일 전'
        },
        history: {
            title: '기록',
            pageTitle: '알림 기록',
            backTitle: '뒤로',
            clearTitle: '기록 지우기',
            cleared: '기록이 지워졌습니다',
            sendFailedHint: '전달되지 않았습니다. 나중에 다시 시도하세요',
            empty: '기록이 없습니다',
            timeFormat: 'YYYY년 MM월 DD일 HH:mm:ss',
            viewEntry: '알림 기록 보기',
            heatToggle: '알림 히트맵',
            heatCount: '{count}건',
            heatLess: '적음',
            heatMore: '많음',
            heatSummary: '최근 3개월 · 총 {count}건',
            unknownDate: '날짜 없음',
            tag: {
                pending: '미확인',
                read: '확인됨',
                failed: '전송 실패'
            }
        },
        introVideo: {
            entry: '30초 소개 보기',
            title: '30초로 보는 Call Me'
        },
        install: {
            entry: '홈 화면에 추가',
            title: '홈 화면에 추가',
            lead: '설치하면 독립된 창으로 열리고 오프라인에서도 동작합니다. 아이콘도 화면 캡처가 아닌 전용 아이콘이 됩니다.',
            step1: 'Safari 하단의 공유 버튼을 탭',
            step2: '목록에서 "홈 화면에 추가"를 선택',
            step3: '오른쪽 위 "추가"를 탭한 뒤 홈 화면에서 실행',
            note: '아이콘이 그대로인가요? 홈 화면의 기존 아이콘을 삭제한 뒤 Safari에서 다시 추가하세요. iOS는 홈 화면 아이콘을 캐시합니다.'
        },
        password: {
            title: '🔐 액세스 인증',
            label: '액세스 비밀번호를 입력하세요',
            placeholder: '비밀번호 입력',
            hint: '안내: 실수로 누르는 것을 막기 위한 접근 안내일 뿐이며, 이 페이지를 열 수 있는 사람은 누구나 우회할 수 있습니다.',
            verifyBtn: '인증',
            errorEmpty: '비밀번호를 입력하세요',
            errorWrong: '잘못된 비밀번호입니다. 다시 시도하세요'
        },
        onboarding: {
            skip: '건너뛰기',
            next: '다음',
            start: '시작'
        },
        icons: {
            bolt: '번개',
            bell: '종',
            'exclamation-triangle': '경고',
            'shield-alt': '방패',
            fire: '불',
            clock: '시계',
            running: '달리기',
            heartbeat: '심장',
            phone: '전화',
            'comment-dots': '메시지',
            envelope: '이메일',
            bullhorn: '방송',
            'hand-paper': '손들기',
            star: '별',
            flag: '깃발',
            gift: '선물',
            'mug-hot': '뜨거운 음료',
            utensils: '식사'
        }
    }
};
