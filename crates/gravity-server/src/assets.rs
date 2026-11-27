use std::borrow::Cow;
use std::fmt::Write as _;

use axum::body::Bytes;
use axum::http::{HeaderMap, HeaderValue, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use rust_embed::{Embed, EmbeddedFile};

#[derive(Embed)]
#[folder = "../../web/dist"]
struct WebAssets;

pub async fn serve_static(headers: HeaderMap, uri: Uri) -> Response {
    let raw_path = uri.path().trim_start_matches('/');
    let path = if raw_path.is_empty() {
        "index.html"
    } else {
        raw_path
    };

    if let Some(content) = WebAssets::get(path) {
        return asset_response(path, content, &headers);
    }

    // SPA fallback to index.html for client-side navigation routes
    if !path.starts_with("api/")
        && !path.starts_with("ws")
        && let Some(index) = WebAssets::get("index.html")
    {
        return asset_response("index.html", index, &headers);
    }

    (StatusCode::NOT_FOUND, "Not Found").into_response()
}

fn format_etag(sha256: &[u8; 32]) -> String {
    let mut tag = String::with_capacity(18);
    tag.push('"');
    for b in &sha256[..8] {
        let _ = write!(&mut tag, "{b:02x}");
    }
    tag.push('"');
    tag
}

fn etag_matches(if_none_match: &str, etag: &str) -> bool {
    if_none_match
        .split(',')
        .map(str::trim)
        .any(|candidate| candidate == "*" || candidate == etag || candidate.strip_prefix("W/") == Some(etag))
}

fn asset_response(path: &str, content: EmbeddedFile, req_headers: &HeaderMap) -> Response {
    let etag = format_etag(&content.metadata.sha256_hash());
    let cache_control = if path.starts_with("assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };

    if req_headers
        .get(header::IF_NONE_MATCH)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|inm| etag_matches(inm, &etag))
    {
        let mut resp = (
            StatusCode::NOT_MODIFIED,
            [(
                header::CACHE_CONTROL,
                HeaderValue::from_static(cache_control),
            )],
        )
            .into_response();
        if let Ok(val) = HeaderValue::from_str(&etag) {
            resp.headers_mut().insert(header::ETAG, val);
        }
        return resp;
    }

    let mime = mime_guess::from_path(path).first_or_octet_stream();
    // Zero-copy static slice in release builds where rust-embed embeds `&'static [u8]`
    let body = match content.data {
        Cow::Borrowed(slice) => Bytes::from_static(slice),
        Cow::Owned(vec) => Bytes::from(vec),
    };

    let mut resp = (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, mime.as_ref().to_string()),
            (header::CACHE_CONTROL, cache_control.to_string()),
        ],
        body,
    )
        .into_response();
    if let Ok(val) = HeaderValue::from_str(&etag) {
        resp.headers_mut().insert(header::ETAG, val);
    }
    resp
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_strong_etag_from_sha256_prefix() {
        let mut hash = [0u8; 32];
        hash[0] = 0xab;
        hash[1] = 0xcd;
        hash[7] = 0x09;
        assert_eq!(format_etag(&hash), "\"abcd000000000009\"");
    }

    #[test]
    fn matches_strong_weak_and_list_if_none_match_headers() {
        let tag = "\"abcd000000000009\"";
        assert!(etag_matches("\"abcd000000000009\"", tag));
        assert!(etag_matches("W/\"abcd000000000009\"", tag));
        assert!(etag_matches("\"1111\", \"abcd000000000009\"", tag));
        assert!(etag_matches("*", tag));
        assert!(!etag_matches("\"deadbeef\"", tag));
    }
}
