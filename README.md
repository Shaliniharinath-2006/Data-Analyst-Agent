# AI Data Analyst Agent

An AI-powered data analysis platform that transforms raw datasets into meaningful insights through automated data processing, statistical analysis, interactive visualizations, and natural-language AI assistance.

## Overview

**AI Data Analyst Agent** is an intelligent data analysis platform designed to simplify exploratory data analysis and make data-driven decision-making more accessible.

Users can upload CSV or Excel datasets and perform automated data profiling, data cleaning, statistical analysis, trend identification, correlation analysis, and anomaly detection through an interactive dashboard.

The platform integrates Google's Gemini API to provide an AI-powered analyst that understands natural-language questions, selects appropriate analytical operations, executes deterministic computations, and generates evidence-based explanations and executive reports.

## Key Features

### 1. Dataset Upload & Processing
- Upload CSV and Excel datasets.
- Automatically identify columns, data types, and dataset structure.
- Generate dataset profiles and data quality summaries.
- Handle missing values and duplicate records.

### 2. Automated Data Cleaning
- Remove duplicate records.
- Handle missing numerical values using median imputation.
- Handle missing categorical values.
- Track cleaning operations and update dataset profiles.

### 3. Statistical Analysis
- Generate descriptive statistics.
- Calculate mean, median, standard deviation, minimum, and maximum.
- Analyze numerical distributions and percentiles.
- Generate histogram-based distribution insights.

### 4. Correlation & Trend Analysis
- Identify relationships between numerical variables.
- Calculate Pearson and Spearman correlations.
- Perform linear regression analysis.
- Identify temporal trends, moving averages, peaks, and troughs.
- Support grouped and filtered analytical comparisons.

### 5. Intelligent Outlier Detection
- Detect anomalies using the Interquartile Range (IQR) method.
- Apply Z-score analysis.
- Highlight unusual observations and statistical deviations.

### 6. AI-Powered Data Analyst
- Ask questions about datasets using natural language.
- Interpret analytical questions using Google's Gemini API.
- Select appropriate analytical tools based on user queries.
- Execute verified statistical computations.
- Generate contextual explanations grounded in computed results.

### 7. Interactive Visualizations & Reports
- Explore datasets through interactive charts.
- Visualize distributions, correlations, trends, and outliers.
- Generate AI-assisted executive reports.
- Present analytical findings in an understandable format.

## System Architecture

The application follows a full-stack architecture with a React frontend, Express backend, deterministic analytics engine, and Gemini-powered AI orchestration.

```text
                 USER
                   |
                   v
          REACT FRONTEND
          (TypeScript)
                   |
                   v
          EXPRESS BACKEND
                   |
          +--------+--------+
          |                 |
          v                 v
    DATA PROCESSING     AI ANALYST AGENT
          |                 |
          v                 v
    ANALYTICS ENGINE    GOOGLE GEMINI
          |                 |
          v                 v
    VERIFIED RESULTS   TOOL SELECTION
          |                 |
          +--------+--------+
                   |
                   v
          INSIGHTS & REPORTS
                   |
                   v
        INTERACTIVE DASHBOARD
```

### AI Analysis Workflow

1. The user uploads a dataset and asks an analytical question.
2. The backend provides dataset context to the Gemini-powered agent.
3. The agent identifies the appropriate analytical operation.
4. It selects from predefined analytical tools.
5. The backend validates the requested columns and parameters.
6. Deterministic functions perform the actual calculations.
7. The computed results are provided to the AI for interpretation.
8. The platform presents insights, tables, and visualizations.

**Design principle:** Numerical calculations are performed by deterministic analytics functions rather than relying on the language model to calculate statistical results.

## Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Backend | Node.js, Express.js |
| AI Integration | Google Gemini API |
| Data Processing | PapaParse, read-excel-file |
| Statistical Analysis | Custom TypeScript Analytics Engine |
| Visualizations | Recharts |
| Build Tools | Vite, esbuild |
| Development | npm, tsx |

## Project Structure

```text
ai-data-analyst-agent/
│
├── server/
│   └── agentEngine.ts
│
├── src/
│   ├── components/
│   │   ├── AnalystView.tsx
│   │   ├── ChatDrawer.tsx
│   │   ├── CorrelationsTrendsView.tsx
│   │   ├── DataQualityView.tsx
│   │   ├── DynamicChart.tsx
│   │   ├── OutliersView.tsx
│   │   ├── ReportModal.tsx
│   │   ├── StatisticsView.tsx
│   │   └── UploadModal.tsx
│   │
│   ├── shared/
│   │   ├── analyticsEngine.ts
│   │   ├── sampleDatasets.ts
│   │   └── types.ts
│   │
│   ├── utils/
│   │   └── fileParser.ts
│   │
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
│
├── server.ts
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── .env.example
└── README.md
```

## Getting Started

### Prerequisites

- Node.js 22 or later
- npm
- Google Gemini API key

### 1. Clone the Repository

```bash
git clone https://github.com/YOUR_USERNAME/ai-data-analyst-agent.git

cd ai-data-analyst-agent
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env` file in the root directory.

```env
GEMINI_API_KEY=your_gemini_api_key
PORT=3000
NODE_ENV=development
DISABLE_HMR=false
```

Obtain your API key from [Google AI Studio](https://aistudio.google.com/apikey).

### 4. Start the Development Server

```bash
npm run dev
```

Open the application at:

`http://localhost:3000`

## Production Build

Generate the production frontend build:

```bash
npm run build
```

Start the application in production mode:

```bash
NODE_ENV=production npm start
```

## Environment Variables

| Variable | Description |
|---|---|
| GEMINI_API_KEY | Google Gemini API authentication |
| PORT | Application server port |
| NODE_ENV | Development or production environment |
| DISABLE_HMR | Controls Vite hot-module reloading |

**Security:** Never commit your actual `.env` file or API keys to GitHub. Use `.env.example` to document required configuration variables.

## Current Limitations

- Uploaded datasets are held in server-side memory and are not permanently persisted.
- Dataset sessions can be lost when the server restarts.
- The application currently operates without a persistent database.
- Large datasets are subject to application upload limits.

## Future Enhancements

- Persistent dataset storage using PostgreSQL.
- Advanced data processing for larger datasets.
- User authentication and personalized workspaces.
- Exportable analytical reports in PDF and Excel formats.
- Advanced forecasting and predictive analytics.
- Multi-dataset analysis and comparison.
- Cloud deployment with scalable infrastructure.

