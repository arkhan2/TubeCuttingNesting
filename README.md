# Tube Cutting Nesting Optimizer

A web application for calculating optimal cuts of stainless steel or metal tubes used in fabrication. This app uses the **First Fit Decreasing (FFD)** algorithm to nest tube parts efficiently.

## Features

- ✅ **Dynamic Input Table**: Add/remove rows for part lengths and quantities
- ✅ **Smart Nesting Algorithm**: First Fit Decreasing (FFD) optimization
- ✅ **Safety Flagging**: Automatically marks tubes as "Safe" or "Unsafe" based on clamp length
- ✅ **Visual Results Display**: Clear presentation of nesting results with color-coded safety indicators
- ✅ **CSV Export**: Export results to CSV file for further analysis
- ✅ **Modern UI**: Beautiful, responsive design with TailwindCSS

## Tech Stack

- React 18
- Vite
- TailwindCSS
- JavaScript (no backend required)

## Setup Instructions

1. **Navigate to the project directory:**
   ```bash
   cd tube-cutting-optimizer
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Run the development server:**
   ```bash
   npm run dev
   ```

4. **Build for production:**
   ```bash
   npm run build
   ```

## How to Use

1. **Set Machine Parameters:**
   - Enter the maximum tube length your machine can handle (default: 3000 mm)
   - Enter the clamp/holding length required (default: 638 mm)
   - Set the raw tube length (default: 6000 mm) - currently for display only

2. **Add Parts:**
   - Click "+ Add Row" to add new part entries
   - Enter the length and quantity for each part
   - Remove rows as needed

3. **Calculate:**
   - Click "Calculate Nesting" to run the FFD algorithm
   - Results will show each tube with its cuts, used length, leftover, and safety status

4. **Export:**
   - Click "Export CSV" to download results as a CSV file

## Algorithm Details

The app uses the **First Fit Decreasing (FFD)** algorithm:
1. All parts are sorted in decreasing order by length
2. Each part is placed in the first tube that has enough remaining space
3. If no existing tube can fit the part, a new tube is created

## Safety Flagging

A tube is marked as "Safe" if its leftover length is greater than or equal to the clamp length. This ensures the tube can be properly held during cutting.

## Example Usage

**Input:**
- Machine Max Length: 3000 mm
- Clamp Length: 638 mm
- Parts:
  - 1200 mm × 5 pieces
  - 800 mm × 3 pieces
  - 600 mm × 4 pieces

**Result:**
The algorithm will nest these parts across multiple tubes, ensuring:
- Each tube doesn't exceed 3000 mm
- Maximum efficiency (minimum leftover)
- Safety flags indicate if leftover is sufficient for clamping

## Future Enhancements

- AI optimization: Try multiple arrangements to maximize "safe" tubes
- Save/load nesting jobs (JSON)
- Support for multiple raw tube sizes with automatic selection
- PDF summary report with all cuts
- Visual diagram of cuts per tube

## License

MIT

