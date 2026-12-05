// nickname.js
//
// 「随机昵称」的候选词库。
//
// 为什么单独一个模块（而不是塞进 translations.js 或 profile.js）：
// - 这里是**内容**而不是界面文案：它不参与 data-i18n 的声明式填充，
//   也不该被 language.applyDeclarativeTexts 重置；
// - 但它是**分语言**的：中文用户不该掷出韩文昵称，所以语言键与
//   state.currentLang 对齐（zh / en / ja / ko），缺语言时回落 zh。
//
// 选词口径（Human 要求：俏皮可爱有趣、不能违规）：
// - 只写具体的小动物 / 食物 / 天气 / 日常小动作，不涉及真人、地域、民族、
//   疾病、外貌评价，也不带脏话谐音与擦边双关；
// - 每条 ≤ 12 字：昵称输入的 maxlength 是 12，超出会被截断成半句；
// - 不做「XX 的傻瓜」这种自贬句式：昵称会出现在通知与被呼叫者的手机上。
import { state } from './state.js';

const POOLS = {
    zh: [
        '糯米团子',
        '揉揉小鱼干',
        '半糖去冰',
        '打盹的橘子',
        '小熊软糖',
        '芝士就是力量',
        '被窝探险家',
        '柚子汽水',
        '云朵收藏家',
        '慢半拍的鱼',
        '偷走月亮',
        '烤面包的猫'
    ],
    en: [
        'Sleepy Cat',
        'Tofu Bunny',
        'Mochi Bear',
        'Lazy Otter',
        'Pixel Duck',
        'Cozy Toast',
        'Boba Fox',
        'Sunny Moth',
        'Noodle Kid',
        'Cloud Pup'
    ],
    ja: [
        'ねむねむ猫',
        'もちもち団子',
        'ふわふわ雲',
        'ひなたぼっこ',
        'こねこ部長',
        'あんこもち',
        'ゆめうつつ',
        'おやつ係',
        'まめだいふく',
        'ぽてぽて歩き'
    ],
    ko: [
        '졸린 고양이',
        '모찌 곰돌이',
        '구름 수집가',
        '몽글몽글',
        '간식 요정',
        '토끼 퐁당',
        '느긋한 너구리',
        '딸기 우유',
        '오늘도 폭신',
        '반짝이는 밤'
    ]
};

export const nickname = {
    /**
     * 取当前语言的候选池。语言非法/缺失时回落中文池。
     *
     * @returns {string[]}
     */
    pool() {
        return POOLS[state.currentLang] || POOLS.zh;
    },

    /**
     * 掷一个昵称。
     *
     * `exclude` 用来避免"点三下还是同一个"：命中当前值时重掷一次；
     * 池子只有 1 条时直接返回，不会死循环。
     *
     * @param {string} [exclude] 需要避开的当前昵称
     * @returns {string} 昵称
     */
    pick(exclude = '') {
        const pool = this.pool();
        if (pool.length <= 1) return pool[0] || '';

        let next = pool[Math.floor(Math.random() * pool.length)];
        for (let i = 0; i < 8 && next === exclude; i++) {
            next = pool[Math.floor(Math.random() * pool.length)];
        }
        return next;
    }
};
