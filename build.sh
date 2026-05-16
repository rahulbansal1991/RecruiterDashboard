#!/bin/bash
set -e

echo "=== Recruiter Dashboard — App Builder ==="
echo ""

# Install PyInstaller if missing
if ! python3 -c "import PyInstaller" 2>/dev/null; then
  echo "Installing PyInstaller..."
  pip3 install pyinstaller
fi

# Clean previous build
rm -rf build dist

echo "Building app (this takes ~30 seconds)..."

pyinstaller \
  --name "Recruiter Dashboard" \
  --windowed \
  --clean \
  --noconfirm \
  --add-data "templates:templates" \
  --add-data "static:static" \
  --hidden-import openpyxl \
  --hidden-import openpyxl.styles \
  --hidden-import openpyxl.styles.fonts \
  --hidden-import openpyxl.styles.fills \
  --hidden-import openpyxl.styles.alignment \
  --hidden-import werkzeug.serving \
  --hidden-import werkzeug.routing \
  app.py

echo ""
echo "✅ Done!"
echo ""
echo "Your app is at:  dist/Recruiter Dashboard.app"
echo ""
echo "To share with your friend:"
echo "  1. Right-click 'Recruiter Dashboard.app' → Compress"
echo "  2. Send the .zip to your friend"
echo "  3. They unzip it and double-click the app"
echo ""
echo "Note: Friend's data is stored in ~/Documents/RecruiterDashboard/"
