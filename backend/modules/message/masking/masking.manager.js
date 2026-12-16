// Masking Manager - implements IMasking (internal to the Message Service) (FR 7.2).
// Hides phone numbers, emails and links typed in chat, so owner and finder stay
// anonymous and arrange the handover through FindIt. Handles Arabic digits too.

const HIDDEN = "[hidden]";

const EMAIL = /[\p{L}\p{N}._%+-]+\s*(@|\(at\)|\[at\]| at )\s*[\p{L}\p{N}.-]+\s*(\.|\(dot\)| dot )\s*[a-z]{2,}/giu;
const URL = /\b((https?:\/\/|www\.)\S+|[a-z0-9-]+\.(com|net|org|io|me|eg|edu|co|app|link|ly|gl)(\/\S*)?)\b/gi;
const HANDLE = /(^|\s)@[a-z0-9_.]{3,}/gi;
// 7+ digits, allowing spaces, dots, dashes, brackets and a leading +
const PHONE = /\+?\d[\d\s().-]{5,}\d/g;

function westernDigits(text) {
    return text
        .replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
        .replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

const DATE = /^\s*(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})\s*$/;

function maskPhones(text) {
    return text.replace(PHONE, match => {
        if (DATE.test(match)) return match; // "2026-12-15" is a date, not a phone number
        return match.replace(/\D/g, "").length >= 7 ? HIDDEN : match;
    });
}

// IMasking.maskText(text) -> text with contact details replaced by [hidden]
function maskText(text) {
    const normal = westernDigits(String(text));

    return maskPhones(
        normal
            .replace(EMAIL, HIDDEN)
            .replace(URL, HIDDEN)
            .replace(HANDLE, (_, space) => `${space}${HIDDEN}`)
    );
}

// IMasking.containsContact(text)
function containsContact(text) {
    return maskText(text) !== westernDigits(String(text));
}

module.exports = {
    maskText,
    containsContact
};
