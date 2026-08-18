// --- AUTO-LOAD FOLDER QUIZZES ---
async function initFolderQuizzes() {
  const sampleFiles = [
    'sample-test-1.txt', 'sample-test-2.txt', 'sample-test-3.txt',
    'sample-test-4.txt', 'sample-test-5.txt', 'sample-test-6.txt',
    'sample-test-7.txt', 'sample-test-8.txt', 'sample-test-9.txt', 'sample-test-10.txt'
  ];

  let quizzes = JSON.parse(localStorage.getItem('quiz_room_library') || '{}');
  let updated = false;

  for (const filename of sampleFiles) {
    const quizName = filename.replace('.txt', '').replace(/-/g, ' ').toUpperCase();
    
    // Skip if already stored so we don't overwrite user edits
    if (quizzes[quizName]) continue;

    try {
      const response = await fetch(`quizzes/${filename}`);
      if (!response.ok) continue;
      const text = await response.text();
      
      const parsedData = typeof parseQuizText === 'function' ? parseQuizText(text) : null;
      
      if (parsedData && parsedData.questions && parsedData.questions.length > 0) {
        quizzes[quizName] = {
          name: quizName,
          timePerQuestion: 20,
          questions: parsedData.questions,
          updatedAt: new Date().toISOString()
        };
        updated = true;
      }
    } catch (err) {
      console.error(`Could not auto-load ${filename}:`, err);
    }
  }

  if (updated) {
    localStorage.setItem('quiz_room_library', JSON.stringify(quizzes));
    if (typeof updateLibrary === 'function') {
      updateLibrary();
    }
  }
}

// Hook into app initialization
document.addEventListener('DOMContentLoaded', () => {
  initFolderQuizzes();
  // Existing app logic handles the rest of startup...
});
