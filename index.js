const { InferenceClient } = require('@huggingface/inference');
const axios = require('axios');
const FormData = require('form-data');

// Hardcoded API Key (untuk penggunaan pribadi)
const HF_TOKEN = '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';
const UPLOAD_API = 'https://ikyyapis-cloud-v1-extra.vercel.app/api/upload.php';

// Initialize Hugging Face Client
const client = new InferenceClient(HF_TOKEN);

// Helper function untuk download gambar dari URL
async function downloadImage(url) {
  try {
    const response = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 30000
    });
    return Buffer.from(response.data);
  } catch (error) {
    throw new Error(`Gagal mendownload gambar: ${error.message}`);
  }
}

// Helper function untuk upload gambar ke CDN
async function uploadToCDN(imageBuffer, filename = 'edited-image.png') {
  try {
    const formData = new FormData();
    formData.append('file', imageBuffer, {
      filename: filename,
      contentType: 'image/png'
    });

    const response = await axios.post(UPLOAD_API, formData, {
      headers: {
        ...formData.getHeaders()
      },
      timeout: 30000
    });

    // Handle berbagai format response dari API upload
    if (response.data && response.data.url) {
      return response.data.url;
    } else if (response.data && response.data.link) {
      return response.data.link;
    } else if (response.data && response.data.file_url) {
      return response.data.file_url;
    } else if (typeof response.data === 'string') {
      // Kadang API return string langsung
      return response.data;
    } else {
      throw new Error('Format response upload tidak dikenali');
    }
  } catch (error) {
    throw new Error(`Gagal upload ke CDN: ${error.message}`);
  }
}

// Vercel Serverless Function Handler
module.exports = async (req, res) => {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  // Handle OPTIONS request
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Only allow GET method
  if (req.method !== 'GET') {
    return res.status(405).json({
      success: false,
      error: 'Method not allowed'
    });
  }

  try {
    const { url, prompt } = req.query;

    // Validasi parameter
    if (!url) {
      return res.status(400).json({
        success: false,
        error: 'Parameter "url" diperlukan',
        example: '/api/qwen-edit?url=https://example.com/image.jpg&prompt=Turn the cat into a tiger'
      });
    }

    if (!prompt) {
      return res.status(400).json({
        success: false,
        error: 'Parameter "prompt" diperlukan',
        example: '/api/qwen-edit?url=https://example.com/image.jpg&prompt=Turn the cat into a tiger'
      });
    }

    console.log(`[INFO] Memproses edit gambar...`);
    console.log(`[INFO] URL: ${url}`);
    console.log(`[INFO] Prompt: ${prompt}`);

    // Download gambar dari URL
    console.log('[INFO] Mendownload gambar...');
    const imageBuffer = await downloadImage(url);
    console.log(`[INFO] Gambar berhasil didownload (${imageBuffer.length} bytes)`);

    // Edit gambar menggunakan Qwen Image Edit
    console.log('[INFO] Mengedit gambar dengan Qwen Image Edit...');
    const editedImage = await client.imageToImage({
      provider: "fal-ai",
      model: "Qwen/Qwen-Image-Edit-2511",
      inputs: imageBuffer,
      parameters: { 
        prompt: prompt 
      }
    });

    console.log('[INFO] Gambar berhasil diedit');

    // Convert Blob ke Buffer untuk upload
    const arrayBuffer = await editedImage.arrayBuffer();
    const editedBuffer = Buffer.from(arrayBuffer);
    console.log(`[INFO] Ukuran hasil edit: ${editedBuffer.length} bytes`);

    // Upload hasil edit ke CDN
    console.log('[INFO] Mengupload hasil edit ke CDN...');
    const uploadedUrl = await uploadToCDN(editedBuffer, `qwen-edit-${Date.now()}.png`);
    console.log(`[INFO] Upload berhasil: ${uploadedUrl}`);

    // Return response JSON
    return res.status(200).json({
      success: true,
      message: 'Gambar berhasil diedit',
      data: {
        original_url: url,
        prompt: prompt,
        edited_url: uploadedUrl,
        timestamp: new Date().toISOString(),
        model: 'Qwen/Qwen-Image-Edit-2511',
        provider: 'fal-ai'
      }
    });

  } catch (error) {
    console.error('[ERROR]', error.message);
    
    return res.status(500).json({
      success: false,
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
};
