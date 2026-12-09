param(
  [Parameter(Mandatory=$true)][string]$Destination,
  [Parameter(Mandatory=$true)][string]$StagingDirectory
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$destinationPath = [IO.Path]::GetFullPath($Destination)
$stage = [IO.Path]::GetFullPath($StagingDirectory)
if ((Test-Path -LiteralPath $stage) -or (Test-Path -LiteralPath $destinationPath)) { throw 'Staging and destination must not already exist.' }
if ($stage.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase) -or $destinationPath.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Use paths outside the repository.' }
New-Item -ItemType Directory -Path $stage | Out-Null
$roots = @('frontend','backend','android','supabase','docs','scripts')
$extensions = @('.md','.json','.ts','.tsx','.mjs','.js','.css','.svg','.png','.jpg','.jpeg','.webp','.gif','.ico','.sql','.toml','.xml','.java','.kt','.kts','.properties','.html','.txt','.yml','.yaml','.woff','.woff2','.ps1')
$skipDirs = @('node_modules','.next','.git','.gradle','build','.vercel','.temp','.branches','snippets','coverage')
function Copy-SafeFolder([string]$relative) {
  $folder = Join-Path $root $relative
  foreach ($item in Get-ChildItem -LiteralPath $folder -Force) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
    $rel = Join-Path $relative $item.Name
    if ($item.PSIsContainer) {
      if ($skipDirs -contains $item.Name -or $item.Name.StartsWith('.')) { continue }
      Copy-SafeFolder $rel
    } else {
      $allowedExample = $item.Name -eq '.env.example'
      $allowedIgnore = $item.Name -in @('.gitignore', '.vercelignore')
      if (!$allowedExample -and !$allowedIgnore -and ($item.Name.StartsWith('.') -or $extensions -notcontains $item.Extension.ToLowerInvariant())) { continue }
      $target = Join-Path $stage $rel
      New-Item -ItemType Directory -Path (Split-Path $target -Parent) -Force | Out-Null
      Copy-Item -LiteralPath $item.FullName -Destination $target
    }
  }
}
foreach ($name in $roots) { if (Test-Path -LiteralPath (Join-Path $root $name)) { Copy-SafeFolder $name } }
Copy-Item -LiteralPath (Join-Path $root 'README.md') -Destination (Join-Path $stage 'README.md')
# Zip entry names use forward slashes for portability outside Windows.
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::Open($destinationPath, [IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($file in Get-ChildItem -LiteralPath $stage -File -Recurse -Force) {
    $entryName = $file.FullName.Substring($stage.Length).TrimStart('\').Replace('\','/')
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $entryName, [IO.Compression.CompressionLevel]::Optimal) | Out-Null
  }
} finally { $archive.Dispose() }
Write-Output "Source archive created: $destinationPath"
Write-Output 'Review source and archive for secrets and personal data before sharing.'
