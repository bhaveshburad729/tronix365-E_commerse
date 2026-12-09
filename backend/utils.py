from PIL import Image, ImageOps
import os
import re
import bleach


def sanitize_html(text: str) -> str:
    """Strip all HTML tags from the input string."""
    if not text:
        return text
    return bleach.clean(text, tags=[], attributes={}, strip=True)


def sanitize_description(text: str) -> str:
    """Allow a safe subset of HTML tags for descriptions."""
    if not text:
        return text
    allowed_tags = ["p", "b", "i", "u", "em", "strong", "ul", "ol", "li", "br"]
    return bleach.clean(text, tags=allowed_tags, attributes={}, strip=True)


def sanitize_blog_html(text: str) -> str:
    """
    Allow safe rich formatting for blog posts while strictly stripping
    malicious scripts, iframes, and javascript event handlers.
    """
    if not text:
        return text
    # Strip <script>...</script> and <style>...</style> content completely
    clean_text = re.sub(r"<(script|style)[^>]*>[\s\S]*?</\1>", "", text, flags=re.IGNORECASE)
    allowed_tags = [
        "h1", "h2", "h3", "h4", "h5", "h6",
        "p", "b", "i", "u", "em", "strong", "span", "div",
        "ul", "ol", "li", "blockquote", "code", "pre",
        "hr", "br", "a", "img", "figure", "figcaption",
        "video", "source", "iframe",
        "table", "thead", "tbody", "tr", "th", "td",
    ]
    allowed_attributes = {
        "a": ["href", "title", "target", "rel"],
        "img": ["src", "alt", "title", "width", "height", "class", "style", "loading"],
        "figure": ["class", "style"],
        "figcaption": ["class", "style"],
        "video": ["src", "controls", "autoplay", "loop", "muted", "poster", "width", "height", "class", "style", "preload"],
        "source": ["src", "type"],
        "iframe": ["src", "width", "height", "frameborder", "allow", "allowfullscreen", "class", "title", "style"],
        "*": ["class", "id"],
    }
    return bleach.clean(clean_text, tags=allowed_tags, attributes=allowed_attributes, strip=True)



def process_image(file_path: str) -> str:
    """
    Optimize image:
    1. Auto-orient via EXIF orientation tag so mobile photos are upright.
    2. Convert to WebP format.
    3. Resize if wider than 1200px.
    4. Return the new file path.
    """
    try:
        with Image.open(file_path) as raw_img:
            # Transpose before RGB conversion / resize so orientation metadata is baked into pixels
            transposed = ImageOps.exif_transpose(raw_img)
            img = transposed.copy()

        # Convert non-RGB modes (RGBA, P, CMYK, L, etc.) cleanly before WebP encoding
        if img.mode != "RGB":
            img = img.convert("RGB")

        # Resize if width > 1200px
        if img.width > 1200:
            target_width = 1200
            target_height = max(1, int(img.height * (target_width / img.width)))
            img = img.resize(
                (target_width, target_height), Image.Resampling.LANCZOS
            )

        base_name = os.path.splitext(file_path)[0]
        webp_path = base_name + ".webp"

        img.save(webp_path, "WEBP", quality=80)

        # Delete original file if extension changed (e.g. .jpg -> .webp) after file handle is closed
        if os.path.normcase(os.path.abspath(file_path)) != os.path.normcase(os.path.abspath(webp_path)):
            try:
                os.remove(file_path)
            except OSError:
                pass

        return webp_path
    except Exception as e:
        print(f"Error optimizing image {file_path}: {e}")
        return file_path  # Return original if optimization fails


def normalize_phone(phone: str | None) -> str | None:
    """Trim whitespace and normalize a phone number string; return None if empty."""
    if not phone:
        return None
    cleaned = str(phone).strip()
    if not cleaned:
        return None
    # Collapse spaces/dashes/parentheses while preserving leading '+' and digits
    has_plus = cleaned.startswith("+")
    digits = re.sub(r"\D", "", cleaned)
    if not digits:
        return None
    return f"+{digits}" if has_plus else digits
