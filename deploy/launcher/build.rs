//! The mode (`ARKVORY_LAUNCHER`: console or remote), the icon and the version resource of the
//! launcher. The version is the release's (`ARKVORY_LAUNCHER_VERSION`), the publisher and the
//! copyright line are the brand's (`name.publisher`, `name.copyright`).

use std::path::Path;

fn main() {
    println!("cargo:rerun-if-env-changed=ARKVORY_LAUNCHER");
    println!("cargo:rerun-if-env-changed=ARKVORY_LAUNCHER_VERSION");
    println!("cargo:rerun-if-env-changed=ARKVORY_LAUNCHER_YEAR");
    let mode = std::env::var("ARKVORY_LAUNCHER").unwrap_or_else(|_| "console".into());
    let description = match mode.as_str() {
        "console" => "Arkvory",
        "remote" => "Arkvory Remote Setup",
        other => panic!("ARKVORY_LAUNCHER={other}: console or remote"),
    };
    println!("cargo:rustc-env=ARKVORY_LAUNCHER_MODE={mode}");
    let version = std::env::var("ARKVORY_LAUNCHER_VERSION").unwrap_or_else(|_| "0.0.0".into());
    let numbers: Vec<u64> = version.split(['-', '+']).next().unwrap_or("0").split('.').map(|n| n.parse().unwrap_or(0)).collect();
    if numbers.len() != 3 {
        panic!("ARKVORY_LAUNCHER_VERSION {version:?} is not a version like 1.2.3");
    }
    let year = std::env::var("ARKVORY_LAUNCHER_YEAR").unwrap_or_else(|_| "2026".into());
    // Every program of the product has the product's icon; the name tells them apart (ADR 0107).
    let icon = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../branding/icons/arkvory.ico");
    println!("cargo:rerun-if-changed={}", icon.display());
    if std::env::var("CARGO_CFG_WINDOWS").is_ok() {
        resource(&icon, description, &version, &numbers, &year);
    }
}

#[cfg(windows)]
fn resource(icon: &Path, description: &str, version: &str, numbers: &[u64], year: &str) {
    let packed = (numbers[0] << 48) | (numbers[1] << 32) | (numbers[2] << 16);
    let mut res = winresource::WindowsResource::new();
    res.set_icon(&icon.display().to_string())
        .set("ProductName", "Arkvory")
        .set("FileDescription", description)
        .set("CompanyName", "ProAnima Studio")
        .set("LegalCopyright", &format!("© {year} ProAnima Studio"))
        .set("FileVersion", version)
        .set("ProductVersion", version)
        .set_version_info(winresource::VersionInfo::FILEVERSION, packed)
        .set_version_info(winresource::VersionInfo::PRODUCTVERSION, packed);
    res.compile().expect("the launcher's resources did not compile");
}

#[cfg(not(windows))]
fn resource(_: &Path, _: &str, _: &str, _: &[u64], _: &str) {}
