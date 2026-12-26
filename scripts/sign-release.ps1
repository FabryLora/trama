# Run once with -Initialize when provisioning a new trust root, before building.
# Ordinary releases use the original, non-exportable Windows user key.
[CmdletBinding()]
param([switch]$Initialize)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$publicPath = Join-Path $root 'src-tauri/update-key.txt'
$keyName = 'Trama release signing v1'
if ($Initialize) {
    if (Test-Path -LiteralPath $publicPath) { throw 'Ya existe una clave de verificación en el proyecto.' }
    if (![Security.Cryptography.CngKey]::Exists($keyName)) {
        $created = [Security.Cryptography.CngKey]::Create([Security.Cryptography.CngAlgorithm]::ECDsaP256, $keyName)
        $created.Dispose()
    }
}
if (![Security.Cryptography.CngKey]::Exists($keyName)) {
    throw 'Falta la clave de firma de Trama en este perfil de Windows.'
}
$key = [Security.Cryptography.CngKey]::Open($keyName)
$signer = [Security.Cryptography.ECDsaCng]::new($key)
try {
    # BCRYPT_ECCPUBLIC_BLOB contains an 8-byte header, then X and Y in big-endian.
    $point = $key.Export([Security.Cryptography.CngKeyBlobFormat]::EccPublicBlob)
    $public = [Convert]::ToBase64String([byte[]](@(4) + $point[8..71]))
    if ($Initialize) {
        [IO.File]::WriteAllText($publicPath, $public + [Environment]::NewLine)
        return
    }
    if ([IO.File]::ReadAllText($publicPath).Trim() -cne $public) { throw 'La clave pública no coincide.' }
    $version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
    $exe = Get-Item -LiteralPath (Join-Path $root "dist/Trama-Windows-$version.exe")
    $hash = (Get-FileHash -LiteralPath $exe.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    $payload = [Text.Encoding]::ASCII.GetBytes("Trama-Windows-$version.exe`n$hash")
    $signature = $signer.SignData($payload,[Security.Cryptography.HashAlgorithmName]::SHA256)
    if (!$signer.VerifyData($payload,$signature,[Security.Cryptography.HashAlgorithmName]::SHA256)) {
        throw 'La verificación de la firma falló.'
    }
    [IO.File]::WriteAllText($exe.FullName + '.sig', [Convert]::ToBase64String($signature))
    "Firma lista para $($exe.Name)"
} finally {
    $signer.Dispose()
    $key.Dispose()
}
