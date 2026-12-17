# Agent Skills setup for RN + Spring Boot monorepo (Antigravity) - Windows
# Run from repo root:  powershell -ExecutionPolicy Bypass -File .\setup-skills.ps1
$ErrorActionPreference = 'Stop'

$SkillsDir = '.agent/skills'
$Tmp = Join-Path ([IO.Path]::GetTempPath()) ("skills-" + [guid]::NewGuid())
New-Item -ItemType Directory -Force $Tmp | Out-Null

if (-not ((Test-Path backend) -and (Test-Path mobile))) { throw 'Run from monorepo root (backend/ + mobile/ required)' }
New-Item -ItemType Directory -Force $SkillsDir | Out-Null
$Utf8 = New-Object System.Text.UTF8Encoding($false)   # UTF-8 without BOM (frontmatter must start with ---)

function Fetch-Skill($Repo, $Src, $Dest) {
    $dir = Join-Path $Tmp ($Repo -replace '/', '_')
    if (-not (Test-Path $dir)) {
        git clone --depth 1 --filter=blob:none --sparse -q "https://github.com/$Repo.git" $dir
        if ($LASTEXITCODE) { throw "clone failed: $Repo" }
    }
    git -C $dir sparse-checkout add $Src
    if (-not (Test-Path "$dir/$Src/SKILL.md")) { throw "SKILL.md not found: $Repo/$Src" }
    $target = Join-Path $SkillsDir $Dest
    if (Test-Path $target) { Remove-Item -Recurse -Force $target }
    Copy-Item -Recurse "$dir/$Src" $target
    # Agent Skills spec: frontmatter name must match folder name
    $md = Join-Path (Resolve-Path $target) 'SKILL.md'
    $text = [IO.File]::ReadAllText($md)
    $text = ([regex]'(?m)^name:.*$').Replace($text, "name: $Dest", 1)
    [IO.File]::WriteAllText($md, $text, $Utf8)
    $sha = git -C $dir rev-parse --short HEAD
    Add-Content "$SkillsDir/SOURCES.lock" "$Dest | $Repo | $Src | $sha"
    Write-Host "  OK $Dest  <-  $Repo/$Src"
}

function New-Skill($Name, $Desc, $Body) {
    $f = "$SkillsDir/$Name/SKILL.md"
    if (Test-Path $f) { Write-Host "  - $Name exists, skipped"; return }
    New-Item -ItemType Directory -Force "$SkillsDir/$Name/references" | Out-Null
    $content = "---`nname: $Name`ndescription: $Desc`n---`n`n$Body`n"
    [IO.File]::WriteAllText((Join-Path (Resolve-Path "$SkillsDir/$Name") 'SKILL.md'), $content, $Utf8)
    Write-Host "  OK $Name"
}

try {
    Write-Host '== Layer 2: community skills (repo-level) =='
    Set-Content "$SkillsDir/SOURCES.lock" 'dest | repo | path | commit'
    Fetch-Skill 'vercel-labs/agent-skills'             'skills/react-native-skills'      'react-native-skills'
    Fetch-Skill 'nextlevelbuilder/ui-ux-pro-max-skill' '.claude/skills/ui-ux-pro-max'    'ui-ux-pro-max'
    Fetch-Skill 'addyosmani/agent-skills'              'skills/api-and-interface-design' 'api-design'

    Write-Host '== Layer 2: internal skill templates =='
    New-Skill 'springboot-conventions' `
      'Use when creating or modifying any Java code under backend/ (controllers, services, repositories, entities, DTOs, exception handling, validation, configuration). Defines Spring Boot conventions for this repo.' `
@'
# Spring Boot Conventions

> TODO: fill in. Keep under ~300 lines; move long examples to references/.

## Package structure
## Layering rules
## DTO / Entity
## Validation & errors
## Persistence
## Testing
## Do not
'@

    New-Skill 'api-contract' `
      'Use when creating or modifying any REST endpoint in backend/ or any API call, request/response type in mobile/. Defines the shared request/response contract between Spring Boot and React Native.' `
@'
# API Contract (backend <-> mobile)

> TODO: fill in. Single source of truth for both sides.

## Base
## Response envelope
```json
{ "success": true, "data": {}, "message": "", "errors": null }
```
## Error format
## Pagination
## Change procedure
1. Update backend DTO + endpoint
2. Update mobile/src/api/types to match
3. Tests on both sides
'@

    New-Skill 'rn-conventions' `
      'Use when creating or modifying any code under mobile/ (screens, components, navigation, state, hooks, API client, styling). Defines React Native conventions for this repo.' `
@'
# React Native Conventions

> TODO: fill in. Performance rules come from react-native-skills; this file holds repo-specific rules only.

## Folder structure
## Navigation
## State & data fetching
## API calls
## Styling & UI
## Testing
## Do not
'@

    # Compat: newer Antigravity builds scan .agents/skills. Junction needs no admin rights.
    if (-not (Test-Path .agents)) {
        New-Item -ItemType Junction -Path .agents -Target (Resolve-Path .agent) | Out-Null
        Write-Host '== Linked .agents -> .agent (junction)'
    }

    Write-Host "`nDone. Installed skills:"
    Get-ChildItem $SkillsDir -Directory | ForEach-Object { if (Test-Path "$($_.FullName)/SKILL.md") { "  $($_.Name)" } }
}
finally {
    Remove-Item -Recurse -Force $Tmp -ErrorAction SilentlyContinue
}
