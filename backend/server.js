const express = require('express');
const cors = require('cors');
const axios = require('axios');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;

// Health Check Route
app.get('/', (req, res) => {
    res.send('Curalink API is running...');
});

// 1. Fetch Clinical Trials (Targeting Recruiting Status)
app.get('/api/trials', async (req, res) => {
    try {
        const { disease } = req.query;
        if (!disease) return res.status(400).json({ error: "Disease query parameter is required." });

        const url = `https://clinicaltrials.gov/api/v2/studies?query.cond=${disease}&filter.overallStatus=RECRUITING&pageSize=10&format=json`;
        const response = await axios.get(url);
        res.json(response.data);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Failed to fetch Clinical Trials." });
    }
});

// 2. Fetch PubMed Research Articles
app.get('/api/pubmed', async (req, res) => {
    try {
        const { query } = req.query;
        if (!query) return res.status(400).json({ error: "Query parameter is required." });

        // Step 1: Search to get IDs
        const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${query}&retmax=15&sort=pub+date&retmode=json`;
        const searchRes = await axios.get(searchUrl);
        const ids = searchRes.data.esearchresult.idlist.join(',');

        if (!ids) return res.json({ result: [] });

        // Step 2: Fetch Summary Data using esummary (returns cleaner JSON than efetch)
        const summaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids}&retmode=json`;
        const summaryRes = await axios.get(summaryUrl);

        res.json(summaryRes.data);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Failed to fetch PubMed data." });
    }
});

// 3. Fetch OpenAlex Publications
app.get('/api/openalex', async (req, res) => {
    try {
        const { query } = req.query;
        if (!query) return res.status(400).json({ error: "Query parameter is required." });

        const url = `https://api.openalex.org/works?search=${query}&per-page=15&page=1&sort=relevance_score:desc`;
        const response = await axios.get(url);
        res.json(response.data);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Failed to fetch OpenAlex data." });
    }
});

// Start Server
// 4. AI Reasoning Route (Connects to local Ollama)
app.post('/api/reason', async (req, res) => {
    try {
        const { query, contextData, history } = req.body;
        
        // Format previous conversation so the AI remembers context
        const chatHistory = history 
            ? history.map(msg => `${msg.role.toUpperCase()}: ${msg.content}`).join('\n') 
            : '';

        const prompt = `
        You are Curalink, an expert AI Medical Research Assistant. 
        Based ONLY on the context data below, answer the user's query.

        Chat History (for context of follow-up questions):
        ${chatHistory}
        
        Context Data (from PubMed, ClinicalTrials, OpenAlex): 
        ${JSON.stringify(contextData)}

        Current User Query: ${query}

        Strictly format your response in Markdown using these EXACT headings:
        ### Condition Overview
        ### Research Insights
        ### Clinical Trials (if applicable)
        ### Source Attribution (List Title, Year, and Platform)

        Do not hallucinate. If data is not in the context, state that clearly.
        `;

        const response = await axios.post('http://localhost:11434/api/generate', {
            model: 'llama3',
            prompt: prompt,
            stream: false
        });

        res.json({ aiResponse: response.data.response });
    } catch (error) {
        console.error("AI Error:", error.message);
        res.status(500).json({ error: "Failed to connect to local LLM." });
    }
});