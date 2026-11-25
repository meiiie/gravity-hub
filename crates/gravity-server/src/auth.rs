use std::path::Path;

use axum::http::HeaderMap;
use rand::RngCore;
use subtle::ConstantTimeEq;

pub const SESSION_COOKIE_NAME: &str = "gravity_session";

#[derive(Clone)]
pub struct AuthConfig {
    token: String,
}

impl AuthConfig {
    pub fn from_token(token: String) -> Self {
        Self { token }
    }

    pub fn load_or_generate(token_file: &Path, explicit: Option<String>) -> std::io::Result<Self> {
        if let Some(tok) = explicit
            && !tok.trim().is_empty()
        {
            return Ok(Self {
                token: tok.trim().to_string(),
            });
        }

        if token_file.is_file() {
            let existing = std::fs::read_to_string(token_file)?;
            let trimmed = existing.trim();
            if trimmed.len() >= 32 {
                return Ok(Self {
                    token: trimmed.to_string(),
                });
            }
        }

        let mut bytes = [0u8; 32];
        rand::rng().fill_bytes(&mut bytes);
        let generated = hex::encode(bytes);

        if let Some(parent) = token_file.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(token_file, format!("{generated}\n"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(token_file, std::fs::Permissions::from_mode(0o600));
        }

        Ok(Self { token: generated })
    }

    pub fn token(&self) -> &str {
        &self.token
    }

    pub fn verify(&self, candidate: &str) -> bool {
        let a = self.token.as_bytes();
        let b = candidate.as_bytes();
        if a.len() != b.len() {
            return false;
        }
        bool::from(a.ct_eq(b))
    }

    pub fn authorize_headers(&self, headers: &HeaderMap, query_token: Option<&str>) -> bool {
        if let Some(auth_val) = headers
            .get(axum::http::header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            && let Some(bearer) = auth_val.strip_prefix("Bearer ")
            && self.verify(bearer.trim())
        {
            return true;
        }

        if let Some(cookie_header) = headers
            .get(axum::http::header::COOKIE)
            .and_then(|v| v.to_str().ok())
        {
            for part in cookie_header.split(';') {
                let trimmed = part.trim();
                if let Some(val) = trimmed.strip_prefix(&format!("{SESSION_COOKIE_NAME}="))
                    && self.verify(val.trim())
                {
                    return true;
                }
            }
        }

        if let Some(qt) = query_token
            && self.verify(qt.trim())
        {
            return true;
        }

        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    #[test]
    fn constant_time_verification_accepts_exact_and_rejects_mismatch() {
        let auth = AuthConfig::from_token("a".repeat(64));
        assert!(auth.verify(&"a".repeat(64)));
        assert!(!auth.verify(&"b".repeat(64)));
        assert!(!auth.verify("short"));
    }

    #[test]
    fn authorizes_bearer_and_cookie_headers() {
        let auth = AuthConfig::from_token("secret-token-value-12345678901234567890".into());

        let mut h1 = HeaderMap::new();
        h1.insert(
            axum::http::header::AUTHORIZATION,
            HeaderValue::from_static("Bearer secret-token-value-12345678901234567890"),
        );
        assert!(auth.authorize_headers(&h1, None));

        let mut h2 = HeaderMap::new();
        h2.insert(
            axum::http::header::COOKIE,
            HeaderValue::from_static(
                "foo=1; gravity_session=secret-token-value-12345678901234567890",
            ),
        );
        assert!(auth.authorize_headers(&h2, None));

        let empty = HeaderMap::new();
        assert!(!auth.authorize_headers(&empty, None));
        assert!(!auth.authorize_headers(&empty, Some("wrong")));
    }
}
