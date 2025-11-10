import { useState } from 'react'

function App() {
  const [clampLength, setClampLength] = useState(638)
  const [rawTubeLength, setRawTubeLength] = useState(3000)
  const [parts, setParts] = useState([
    { id: 1, length: '', quantity: '' }
  ])
  const [results, setResults] = useState(null)
  const [warning, setWarning] = useState(null)
  const [bulkInput, setBulkInput] = useState('')
  const [isCalculating, setIsCalculating] = useState(false)
  const [progress, setProgress] = useState({ current: 0, total: 0, strategy: '' })

  // Add a new part row
  const addPart = () => {
    setParts([...parts, { id: Date.now(), length: '', quantity: '' }])
  }

  // Remove a part row
  const removePart = (id) => {
    if (parts.length > 1) {
      setParts(parts.filter(part => part.id !== id))
    }
  }

  // Update part field
  const updatePart = (id, field, value) => {
    setParts(parts.map(part => 
      part.id === id ? { ...part, [field]: value } : part
    ))
  }

  // Handle Tab key to add new row
  const handleKeyDown = (e, partId, isLastRow) => {
    if (e.key === 'Tab' && !e.shiftKey && isLastRow) {
      // If Tab is pressed on the last row's quantity field, add new row
      if (e.target.type === 'number' && parts[parts.length - 1].id === partId) {
        e.preventDefault()
        const newId = Date.now()
        setParts([...parts, { id: newId, length: '', quantity: '' }])
        
        // Focus the new row's length input after a brief delay
        setTimeout(() => {
          const newInput = document.querySelector(`input[data-part-id="${newId}"]`)
          if (newInput) newInput.focus()
        }, 0)
      }
    }
  }

  // Parse bulk input and populate parts
  const parseBulkInput = () => {
    if (!bulkInput.trim()) return

    const lines = bulkInput.split('\n').filter(line => line.trim())
    const newParts = []

    lines.forEach(line => {
      // Try to match patterns like "1200 x 5" or "1200×5" or "1200 x5" etc.
      // Also handle "1200, 5" or "1200: 5" formats
      // Handle both × (Unicode multiplication) and x/X
      const patterns = [
        /(\d+(?:\.\d+)?)\s*[×xX]\s*(\d+)/,         // "1725 × 8" or "1200 x 5" or "1200X5"
        /(\d+(?:\.\d+)?)\s*,\s*(\d+)/,             // "1200, 5"
        /(\d+(?:\.\d+)?)\s*:\s*(\d+)/,             // "1200: 5"
        /(\d+(?:\.\d+)?)\s+(\d+)/,                 // "1200 5"
        /^(\d+(?:\.\d+)?)\s*$/                      // Just a number (quantity 1)
      ]

      let matched = false
      for (const pattern of patterns) {
        const match = line.trim().match(pattern)
        if (match) {
          const length = parseFloat(match[1])
          const quantity = match[2] ? parseInt(match[2]) : 1
          
          if (length > 0 && quantity > 0) {
            newParts.push({ id: Date.now() + Math.random(), length: length.toString(), quantity: quantity.toString() })
            matched = true
            break
          }
        }
      }
    })

    if (newParts.length > 0) {
      // Merge duplicate sizes within the parsed data itself
      const mergedNewParts = []
      newParts.forEach(newPart => {
        const length = parseFloat(newPart.length)
        const existingIndex = mergedNewParts.findIndex(
          p => parseFloat(p.length) === length
        )
        if (existingIndex >= 0) {
          // Merge: add quantities if same size appears multiple times in input
          const currentQty = parseInt(mergedNewParts[existingIndex].quantity) || 0
          const newQty = parseInt(newPart.quantity) || 0
          mergedNewParts[existingIndex].quantity = (currentQty + newQty).toString()
        } else {
          // Add new part
          mergedNewParts.push(newPart)
        }
      })
      
      // Replace existing parts with parsed parts (don't merge with existing table)
      setParts(mergedNewParts.length > 0 ? mergedNewParts : [{ id: Date.now(), length: '', quantity: '' }])
      setBulkInput('') // Clear the input
    } else {
      setWarning('No valid patterns found. Please use format: "1200 x 5" or "1200, 5" (one per line)')
    }
  }

  // Optimized bin-packing algorithm with combinatorial search
  const calculateNesting = async () => {
    // Clear previous warnings
    setWarning(null)
    setIsCalculating(true)
    setProgress({ current: 0, total: 6, strategy: 'Initializing...' })
    
    try {
      // Build list of all parts with their quantities
      const allParts = []
      parts.forEach(part => {
        const length = parseFloat(part.length)
        const quantity = parseInt(part.quantity)
        if (length > 0 && quantity > 0) {
          for (let i = 0; i < quantity; i++) {
            allParts.push(length)
          }
        }
      })

      if (allParts.length === 0) {
        setWarning('Please enter at least one part with valid length and quantity.')
        setResults(null)
        setIsCalculating(false)
        return
      }

      const maxTubeLength = parseFloat(rawTubeLength) // Use raw tube length
      const clampLen = parseFloat(clampLength)
      const usableLength = maxTubeLength // Full raw tube length is usable

      // Check if any part is too large
      const oversizedParts = allParts.filter(p => p > maxTubeLength)
      if (oversizedParts.length > 0) {
        setWarning(`Part length ${oversizedParts[0]} mm exceeds the raw tube length ${maxTubeLength} mm.`)
        setResults(null)
        setIsCalculating(false)
        return
      }

      // Try multiple optimization strategies and pick the best
      // Using only simple, fast algorithms to prevent UI blocking
      const strategies = [
        { name: 'Minimum Leftover (Aggressive)', fn: () => minimumLeftoverNesting(allParts, maxTubeLength, clampLen, usableLength) },
        { name: 'Best Fit Decreasing (Safe)', fn: () => bestFitDecreasingSafe(allParts, maxTubeLength, clampLen, usableLength) },
        { name: 'Best Fit Decreasing', fn: () => bestFitDecreasing(allParts, maxTubeLength, clampLen, usableLength) },
        { name: 'First Fit Decreasing', fn: () => firstFitDecreasing(allParts, maxTubeLength, clampLen, usableLength) }
      ]

      let bestResult = null
      let bestScore = Infinity
      let strategyIndex = 0

      for (const strategy of strategies) {
        strategyIndex++
        setProgress({ 
          current: strategyIndex, 
          total: strategies.length, 
          strategy: `Running ${strategy.name}...` 
        })
        
        // Allow UI to update - longer delay to prevent UI blocking
        await new Promise(resolve => setTimeout(resolve, 50))
        
        try {
          const result = strategy.fn()
          if (result && result.isValid) {
            // Score: prefer safe tubes but allow nesting without them, minimize leftover (aim for 100% usage)
            const totalLeftover = result.summary.totalLeftover
            const hasOneSafe = result.summary.safeTubes >= 1
            
            // Calculate waste - we want leftover = 0 for 100% usage
            let waste = 0
            let perfectTubes = 0 // Tubes with leftover = 0 (100% usage)
            result.tubes.forEach(tube => {
              if (tube.leftover <= 1) {
                perfectTubes++ // Perfect consumption (100%)
              } else if (tube.leftover < clampLen) {
                // Unsafe tube - moderate penalty (prefer safe tubes but allow unsafe)
                waste += (clampLen - tube.leftover) * 50
              } else {
                // Safe tube - penalize leftover (prefer 100% usage)
                waste += tube.leftover * 5
              }
            })
            
            // Score: prefer safe tubes (small bonus), maximize perfect tubes, minimize waste
            // No safe tubes: small penalty (100) instead of huge penalty (1000000)
            const safeBonus = hasOneSafe ? 0 : 100
            const score = safeBonus + waste - (perfectTubes * 1000) + totalLeftover
            
            if (score < bestScore) {
              bestScore = score
              bestResult = result
            }
          }
        } catch (error) {
          console.error(`Error in ${strategy.name}:`, error)
          // Continue with next strategy
        }
      }

      setProgress({ current: strategies.length, total: strategies.length, strategy: 'Finalizing results...' })
      await new Promise(resolve => setTimeout(resolve, 100))

      if (!bestResult || !bestResult.isValid) {
        setWarning('Unable to find a valid nesting solution. Please check your input parameters.')
        setResults(null)
        setIsCalculating(false)
        return
      }

      // Informational messages about safe tubes
      if (bestResult.summary.safeTubes === 0) {
        setWarning('ℹ️ INFO: No tube in the nesting plan is Safe (no part length > clamp length OR leftover < 0). Nesting completed for maximum material usage, but clamping may require manual handling.')
      } else if (bestResult.summary.safeTubes < bestResult.summary.totalTubes) {
        const unsafeCount = bestResult.summary.totalTubes - bestResult.summary.safeTubes
        setWarning(`ℹ️ INFO: ${unsafeCount} out of ${bestResult.summary.totalTubes} tube(s) are not Safe (no part length > clamp length OR leftover < 0). At least one tube is Safe, which is acceptable for maximum material usage.`)
      } else {
        setWarning(null)
      }

      setResults({ tubes: bestResult.tubes, summary: bestResult.summary })
      setProgress({ current: strategies.length, total: strategies.length, strategy: 'Complete!' })
    } catch (error) {
      console.error('Error in calculateNesting:', error)
      setWarning(`Error during calculation: ${error.message}. Please try again.`)
      setResults(null)
    } finally {
      setIsCalculating(false)
      setTimeout(() => setProgress({ current: 0, total: 0, strategy: '' }), 500)
    }
  }

  // Best Fit Decreasing: Place each item in the bin that leaves the smallest leftover
  const bestFitDecreasing = (allParts, maxTubeLength, clampLen, usableLength) => {
    const sortedParts = [...allParts].sort((a, b) => b - a)
    const tubes = []

    sortedParts.forEach((partLength, index) => {
      const isLastPart = index === sortedParts.length - 1
      let bestTubeIndex = -1
      let bestLeftover = Infinity

      // Find the best tube to place this part (use cached used value)
      for (let i = 0; i < tubes.length; i++) {
        const currentTotal = tubes[i].used || 0 // Use cached value instead of recalculating
        const isFinal = tubes[i].isFinal || false
        const tubeLimit = maxTubeLength // Use full raw tube length

        if (currentTotal + partLength <= tubeLimit) {
          const leftover = maxTubeLength - (currentTotal + partLength)
          if (leftover < bestLeftover && leftover >= 0) {
            bestLeftover = leftover
            bestTubeIndex = i
          }
        }
      }

      // Place in best tube or create new one
      if (bestTubeIndex >= 0) {
        const tube = tubes[bestTubeIndex]
        tube.cuts.push(partLength)
        tube.used += partLength
        // Ensure used doesn't exceed maxTubeLength
        tube.used = Math.min(tube.used, maxTubeLength)
        // Ensure leftover is never negative
        tube.leftover = Math.max(0, maxTubeLength - tube.used)
        // Safe if: at least one part length > clampLen AND leftover >= 0
        const hasLargePart = tube.cuts.some(cut => parseFloat(cut) > clampLen)
        tube.safe = hasLargePart && tube.leftover >= 0
        if (isLastPart) {
          tubes.forEach((t, idx) => t.isFinal = (idx === bestTubeIndex))
        }
      } else {
        const tubeLimit = usableLength // All tubes must be safe
        if (partLength > tubeLimit) return null

        if (isLastPart) {
          tubes.forEach(t => t.isFinal = false)
        }

        tubes.push({
          tubeNumber: tubes.length + 1,
          cuts: [partLength],
          used: partLength,
          leftover: Math.max(0, maxTubeLength - partLength),
          safe: partLength > clampLen && (maxTubeLength - partLength) >= 0,
          isFinal: isLastPart
        })
      }
    })

    return validateAndFormatResult(tubes, maxTubeLength, clampLen)
  }

  // Worst Fit Decreasing: Place each item in the bin that leaves the largest leftover (better for uniform distribution)
  const worstFitDecreasing = (allParts, maxTubeLength, clampLen, usableLength) => {
    const sortedParts = [...allParts].sort((a, b) => b - a)
    const tubes = []

    sortedParts.forEach((partLength, index) => {
      const isLastPart = index === sortedParts.length - 1
      let worstTubeIndex = -1
      let worstLeftover = -1

      for (let i = 0; i < tubes.length; i++) {
        const currentTotal = tubes[i].used || 0 // Use cached value
        const isFinal = tubes[i].isFinal || false
        const tubeLimit = maxTubeLength // Use full raw tube length

        if (currentTotal + partLength <= tubeLimit) {
          const leftover = maxTubeLength - (currentTotal + partLength)
          if (leftover > worstLeftover) {
            worstLeftover = leftover
            worstTubeIndex = i
          }
        }
      }

      if (worstTubeIndex >= 0) {
        const tube = tubes[worstTubeIndex]
        tube.cuts.push(partLength)
        tube.used += partLength
        // Ensure used doesn't exceed maxTubeLength
        tube.used = Math.min(tube.used, maxTubeLength)
        // Ensure leftover is never negative
        tube.leftover = Math.max(0, maxTubeLength - tube.used)
        // Safe if: at least one part length > clampLen AND leftover >= 0
        const hasLargePart = tube.cuts.some(cut => parseFloat(cut) > clampLen)
        tube.safe = hasLargePart && tube.leftover >= 0
        if (isLastPart) {
          tubes.forEach((t, idx) => t.isFinal = (idx === worstTubeIndex))
        }
      } else {
        const tubeLimit = usableLength // All tubes must be safe
        if (partLength > tubeLimit) return null

        if (isLastPart) {
          tubes.forEach(t => t.isFinal = false)
        }

        tubes.push({
          tubeNumber: tubes.length + 1,
          cuts: [partLength],
          used: partLength,
          leftover: Math.max(0, maxTubeLength - partLength),
          safe: partLength > clampLen && (maxTubeLength - partLength) >= 0,
          isFinal: isLastPart
        })
      }
    })

    return validateAndFormatResult(tubes, maxTubeLength, clampLen)
  }

  // First Fit Decreasing: Original algorithm for comparison
  const firstFitDecreasing = (allParts, maxTubeLength, clampLen, usableLength) => {
    const sortedParts = [...allParts].sort((a, b) => b - a)
    const tubes = []

    sortedParts.forEach((partLength, index) => {
      const isLastPart = index === sortedParts.length - 1
      let placed = false

      for (let i = 0; i < tubes.length; i++) {
        const currentTotal = tubes[i].used || 0 // Use cached value
        const isFinal = tubes[i].isFinal || false
        const tubeLimit = maxTubeLength // Use full raw tube length

        if (currentTotal + partLength <= tubeLimit) {
          tubes[i].cuts.push(partLength)
          tubes[i].used += partLength
          // Ensure used doesn't exceed maxTubeLength
          tubes[i].used = Math.min(tubes[i].used, maxTubeLength)
          // Ensure leftover is never negative
          tubes[i].leftover = Math.max(0, maxTubeLength - tubes[i].used)
          tubes[i].safe = tubes[i].leftover >= clampLen
          if (isLastPart) {
            tubes.forEach((t, idx) => t.isFinal = (idx === i))
          }
          placed = true
          break
        }
      }

      if (!placed) {
        const tubeLimit = usableLength // All tubes must be safe
        if (partLength > tubeLimit) return null

        if (isLastPart) {
          tubes.forEach(t => t.isFinal = false)
        }

        tubes.push({
          tubeNumber: tubes.length + 1,
          cuts: [partLength],
          used: partLength,
          leftover: Math.max(0, maxTubeLength - partLength),
          safe: partLength > clampLen && (maxTubeLength - partLength) >= 0,
          isFinal: isLastPart
        })
      }
    })

    return validateAndFormatResult(tubes, maxTubeLength, clampLen)
  }

  // Best Fit Decreasing with Safe priority: Prioritizes safe tubes and minimizes leftover
  const bestFitDecreasingSafe = (allParts, maxTubeLength, clampLen, usableLength) => {
    const sortedParts = [...allParts].sort((a, b) => b - a)
    const tubes = []

    sortedParts.forEach((partLength, index) => {
      const isLastPart = index === sortedParts.length - 1
      let bestTubeIndex = -1
      let bestScore = Infinity

      // Find the best tube to place this part
      // Prioritize: 1) Safe tubes 2) Smallest leftover
      for (let i = 0; i < tubes.length; i++) {
        const currentTotal = tubes[i].used || 0 // Use cached value
        const isFinal = tubes[i].isFinal || false
        const tubeLimit = maxTubeLength // Use full raw tube length

        if (currentTotal + partLength <= tubeLimit) {
          const newTotal = currentTotal + partLength
          const leftover = maxTubeLength - newTotal
          // Check if tube will be safe: at least one part > clampLen AND leftover >= 0
          const allParts = [...tubes[i].cuts, partLength]
          const hasLargePart = allParts.some(p => p > clampLen)
          const willBeSafe = hasLargePart && leftover >= 0
          const currentSafe = tubes[i].safe || false
          
          // Score: prioritize minimizing leftover (primary goal)
          // Lower score is better
          let score = leftover * 2 // Heavily weight leftover
          if (!willBeSafe && !currentSafe) {
            score += 10000 // Heavy penalty for unsafe tubes
          } else if (!willBeSafe && currentSafe) {
            score += 5000 // Medium penalty for making safe tube unsafe
          }
          
          // Prefer filling closer to target (maxTubeLength for 100% usage) - this minimizes leftover
          const targetFill = maxTubeLength
          const distanceFromTarget = Math.abs(newTotal - targetFill)
          score += distanceFromTarget * 0.5 // Increased weight for target distance
          
          // Extra penalty for large leftover values
          if (leftover > 200) {
            score += (leftover - 200) * 2
          }
          
          // Bonus for 100% usage (leftover = 0)
          if (leftover <= 1) {
            score -= 500
          }
          
          if (score < bestScore) {
            bestScore = score
            bestTubeIndex = i
          }
        }
      }

      // Place in best tube or create new one
      if (bestTubeIndex >= 0) {
        const tube = tubes[bestTubeIndex]
        tube.cuts.push(partLength)
        tube.used += partLength
        // Ensure used doesn't exceed maxTubeLength
        tube.used = Math.min(tube.used, maxTubeLength)
        // Ensure leftover is never negative
        tube.leftover = Math.max(0, maxTubeLength - tube.used)
        // Safe if: at least one part length > clampLen AND leftover >= 0
        const hasLargePart = tube.cuts.some(cut => parseFloat(cut) > clampLen)
        tube.safe = hasLargePart && tube.leftover >= 0
        if (isLastPart) {
          tubes.forEach((t, idx) => t.isFinal = (idx === bestTubeIndex))
        }
      } else {
        const tubeLimit = usableLength // All tubes must be safe
        if (partLength > tubeLimit) return null

        if (isLastPart) {
          tubes.forEach(t => t.isFinal = false)
        }

        tubes.push({
          tubeNumber: tubes.length + 1,
          cuts: [partLength],
          used: partLength,
          leftover: Math.max(0, maxTubeLength - partLength),
          safe: partLength > clampLen && (maxTubeLength - partLength) >= 0,
          isFinal: isLastPart
        })
      }
    })

    return validateAndFormatResult(tubes, maxTubeLength, clampLen)
  }

  // Helper to get pattern signature for tracking combinations
  const getPatternSignature = (combo) => {
    const sorted = [...combo].sort((a, b) => b - a)
    return sorted.join(',')
  }
  
  // Find varied optimal combination that avoids recent patterns
  const findVariedOptimalCombination = (parts, maxLength, target, clampLen, recentPatterns, mustBeSafe = false) => {
    if (!parts || parts.length === 0) return []
    
    // If must be safe, limit to maxLength - clampLen, otherwise can use full maxLength
    const maxAllowed = mustBeSafe ? maxLength - clampLen : maxLength
    const minTarget = mustBeSafe ? target - 100 : target - 200 // Allow some flexibility but aim high
    const bestTarget = target
    
    // Try to find combination that fills close to target
    const candidates = []
    
    // Strategy: Try different greedy approaches
    for (let strategy = 0; strategy < 3; strategy++) {
      const combo = []
      let total = 0
      
      const sorted = strategy === 0 ? [...parts].sort((a, b) => b - a) :
                     strategy === 1 ? [...parts].sort((a, b) => a - b) :
                     [...parts].sort(() => Math.random() - 0.5).slice(0, Math.min(30, parts.length))
      
      for (const part of sorted) {
        if (total + part <= maxAllowed) {
          const newTotal = total + part
          const leftover = maxLength - newTotal
          
          // For safe tubes: require at least one part > clampLen AND leftover >= 0
          // For other tubes: allow leftover >= 0 (100% usage)
          if (leftover >= 0) {
            // Check if adding this part makes it safe (has large part)
            const comboWithPart = [...combo, part]
            const hasLargePart = comboWithPart.some(cut => parseFloat(cut) > clampLen)
            const isSafe = hasLargePart && leftover >= 0
            
            // Always add if below target or if it's safe when needed
            if (newTotal <= bestTarget || (mustBeSafe && isSafe) || !mustBeSafe) {
              combo.push(part)
              total = newTotal
            } 
            // Add if it gets us closer to target and we're not too far over
            else if (newTotal <= maxAllowed && leftover < (maxLength - total)) {
              combo.push(part)
              total = newTotal
            }
            
            // Stop if we're very close to target
            if (Math.abs(target - total) <= 20 || total >= minTarget) {
              break
            }
          } else {
            break
          }
        }
      }
      
      // Must meet minimum fill requirement
      const minFillRequired = mustBeSafe ? clampLen + 1 : 1
      if (combo.length > 0 && total >= minFillRequired) {
        const leftover = maxLength - total
        
        // Check safety: at least one part > clampLen AND leftover >= 0
        const hasLargePart = combo.some(cut => parseFloat(cut) > clampLen)
        const isSafe = hasLargePart && leftover >= 0
        
        // Only accept if it meets safety requirements
        if ((mustBeSafe && isSafe) || (!mustBeSafe && leftover >= 0)) {
          const pattern = getPatternSignature(combo)
          const isRepetitive = recentPatterns.has(pattern)
          // Score: lower leftover preferred, penalize repetition, bonus for 100% usage
          const score = leftover + (isRepetitive ? 300 : 0) - (leftover <= 1 ? 200 : 0) - Math.min(100, Math.abs(target - total))
          
          candidates.push({ combo, score, total, leftover, isSafe })
        }
      }
    }
    
    // Pick best (low leftover, non-repetitive)
    if (candidates.length > 0) {
      candidates.sort((a, b) => a.score - b.score)
      return candidates[0].combo
    }
    
    return []
  }
  
  // Efficient Minimum Leftover Nesting: Avoids repetition and minimizes leftover
  const minimumLeftoverNesting = (allParts, maxTubeLength, clampLen, usableLength) => {
    try {
      if (!allParts || allParts.length === 0) return null
      
      // Use frequency map for efficiency
      const partFreq = new Map()
      allParts.forEach(part => {
        partFreq.set(part, (partFreq.get(part) || 0) + 1)
      })
      
      const tubes = []
      const targetFill = maxTubeLength // Target: fill to full raw tube length (100% usage, leftover = 0)
      const minFill = clampLen + 1 // Minimum to ensure safety (for the one safe tube)
      
      // Track recent combination patterns to avoid repetition
      const recentPatterns = new Set()
      const maxPatternMemory = 5 // Remember last 5 patterns
      
      // Track if we have at least one safe tube
      let hasSafeTube = false
      
      // Efficiently process parts
      const getAvailableParts = () => {
        const available = []
        partFreq.forEach((count, part) => {
          for (let i = 0; i < count; i++) {
            available.push(parseFloat(part))
          }
        })
        return available
      }
      
      while (partFreq.size > 0) {
        const remainingParts = getAvailableParts()
        if (remainingParts.length === 0) break
        
        // Try multiple strategies to find a good, non-repetitive combination
        let bestCombination = null
        let bestScore = Infinity
        const candidates = []
        
            // Try to get a safe tube if possible, but don't require it
            const needsSafeTube = false // Allow nesting without safe tubes - prefer safe but not required
        
        // Strategy 1: Try different sort orders to find varied combinations
        const sortOrders = [
          (a, b) => b - a, // Descending (default)
          (a, b) => a - b, // Ascending
          () => Math.random() - 0.5, // Random (limited use)
        ]
        
        for (let sortIdx = 0; sortIdx < Math.min(2, sortOrders.length); sortIdx++) {
          const sorted = [...remainingParts].sort(sortOrders[sortIdx])
          
          // Try multiple starting points
          for (let startOffset = 0; startOffset < Math.min(3, sorted.length); startOffset++) {
            const rotated = [...sorted.slice(startOffset), ...sorted.slice(0, startOffset)]
            // If we need a safe tube, target maxTubeLength - clampLen, otherwise target 100% usage
            const target = needsSafeTube ? maxTubeLength - clampLen : targetFill
            const combo = findVariedOptimalCombination(rotated, maxTubeLength, target, clampLen, recentPatterns, needsSafeTube)
            
            if (combo && combo.length > 0) {
              const used = combo.reduce((sum, p) => sum + p, 0)
              const leftover = maxTubeLength - used
              
              // Allow 100% usage (leftover = 0) or safe usage (at least one part > clampLen and leftover >= 0)
              const hasLargePart = combo.some(cut => parseFloat(cut) > clampLen)
              const isSafe = hasLargePart && leftover >= 0
              if (used >= minFill && leftover >= 0) {
                const pattern = getPatternSignature(combo)
                const isRepetitive = recentPatterns.has(pattern)
                
                // Score: lower leftover preferred, penalize repetition, prefer 100% usage
                const score = leftover + (isRepetitive ? 500 : 0) - (leftover <= 1 ? 200 : 0) - (used > targetFill - 100 ? 100 : 0)
                
                candidates.push({ combo, score, used, leftover, pattern, isSafe })
              }
            }
          }
        }
        
        // Pick best candidate (low leftover, non-repetitive preferred, safe if needed)
        if (candidates.length > 0) {
          // If we need a safe tube, prioritize safe candidates
          if (needsSafeTube) {
            const safeCandidates = candidates.filter(c => c.isSafe)
            if (safeCandidates.length > 0) {
              safeCandidates.sort((a, b) => a.score - b.score)
              bestCombination = safeCandidates[0].combo
              hasSafeTube = true
            } else {
              candidates.sort((a, b) => a.score - b.score)
              bestCombination = candidates[0].combo
            }
          } else {
            candidates.sort((a, b) => a.score - b.score)
            bestCombination = candidates[0].combo
            if (candidates[0].isSafe) hasSafeTube = true
          }
          
          // Track pattern
          const pattern = getPatternSignature(bestCombination)
          recentPatterns.add(pattern)
          if (recentPatterns.size > maxPatternMemory) {
            const first = recentPatterns.values().next().value
            recentPatterns.delete(first)
          }
        }
        
        if (bestCombination && bestCombination.length > 0) {
          const used = bestCombination.reduce((sum, p) => sum + p, 0)
          // Ensure used doesn't exceed maxTubeLength
          const clampedUsed = Math.min(used, maxTubeLength)
          // Ensure leftover is never negative
          const leftover = Math.max(0, maxTubeLength - clampedUsed)
          
          // Remove used parts
          bestCombination.forEach(part => {
            const count = partFreq.get(part)
            if (count > 1) {
              partFreq.set(part, count - 1)
            } else {
              partFreq.delete(part)
            }
          })
          
          tubes.push({
            tubeNumber: tubes.length + 1,
            cuts: [...bestCombination],
            used: clampedUsed,
            leftover: leftover,
            safe: (() => {
            const hasLargePart = bestCombination.some(cut => parseFloat(cut) > clampLen)
            return hasLargePart && leftover >= 0
          })(),
            isFinal: false
          })
        } else {
          // Fallback: take largest part
          const sorted = remainingParts.sort((a, b) => b - a)
          const largestPart = sorted[0]
          if (largestPart && largestPart <= maxTubeLength) {
            const count = partFreq.get(largestPart)
            if (count > 1) {
              partFreq.set(largestPart, count - 1)
            } else {
              partFreq.delete(largestPart)
            }
            
            // Ensure leftover is never negative
            const leftover = Math.max(0, maxTubeLength - largestPart)
            // Safe if: part length > clampLen AND leftover >= 0
            const isSafe = largestPart > clampLen && leftover >= 0
            if (isSafe) hasSafeTube = true
            
            tubes.push({
              tubeNumber: tubes.length + 1,
              cuts: [largestPart],
              used: largestPart,
              leftover: leftover,
              safe: isSafe,
              isFinal: false
            })
          } else {
            break
          }
        }
      }
      
      // Mark final tube
      if (tubes.length > 0) {
        tubes[tubes.length - 1].isFinal = true
      }
      
      // Aggressive post-optimization to minimize leftover
      const optimizedTubes = postOptimizePackingFast(tubes, maxTubeLength, clampLen, usableLength)
      
      return validateAndFormatResult(optimizedTubes, maxTubeLength, clampLen)
    } catch (error) {
      console.error('Error in minimumLeftoverNesting:', error)
      return null
    }
  }
  
  
  // Efficient Dynamic Programming subset-sum solver with memoization
  // Targets 100% consumption: aims for leftover = 0 (used = maxLength)
  const findOptimalCombinationDP = (parts, maxLength, targetLength, clampLen, mustBeSafe = false) => {
    if (!parts || parts.length === 0) return []
    
    const sorted = [...parts].sort((a, b) => b - a)
    // Target is maxLength for 100% consumption (leftover = 0)
    // If mustBeSafe, target is (maxLength - clampLen) to ensure safety
    const target = mustBeSafe ? maxLength - clampLen : maxLength
    
    // Memoization cache for DP
    const memo = new Map()
    
    // DP function to find best combination - prioritizes leftover = clampLen
    const dp = (idx, currentSum, bestSoFar) => {
      if (idx >= sorted.length) return bestSoFar
      
      const key = `${idx}-${currentSum.toFixed(1)}`
      if (memo.has(key)) return memo.get(key)
      
      const partVal = sorted[idx]
      let result = bestSoFar
      
      // Try including this part
      const maxAllowed = mustBeSafe ? maxLength - clampLen : maxLength // Full length if not must be safe
      if (currentSum + partVal <= maxAllowed) {
        const newSum = currentSum + partVal
        const leftover = maxLength - newSum
        
        // Must be safe if required (at least one part > clampLen AND leftover >= 0), otherwise allow 100% usage
        if (leftover >= 0) {
          const newCombo = [...bestSoFar.combo, partVal]
          // Check if this combination is safe (has large part)
          const hasLargePart = newCombo.some(cut => parseFloat(cut) > clampLen)
          const isSafe = hasLargePart && leftover >= 0
          
          // Only proceed if it meets safety requirements
          if ((mustBeSafe && isSafe) || !mustBeSafe) {
            // Calculate how close we are to ideal (leftover = 0 for 100% usage)
            const idealLeftover = 0
            const leftoverDeviation = Math.abs(leftover - idealLeftover)
            const distanceFromTarget = Math.abs(target - newSum)
            
            // Update if this is better (closer to target or closer to ideal leftover)
            if (distanceFromTarget < bestSoFar.distance || 
                (distanceFromTarget === bestSoFar.distance && leftoverDeviation < bestSoFar.leftoverDeviation) ||
                (leftoverDeviation === bestSoFar.leftoverDeviation && leftover < bestSoFar.leftover)) {
              result = { 
                combo: newCombo, 
                sum: newSum, 
                leftover: leftover, 
                leftoverDeviation: leftoverDeviation,
                distance: distanceFromTarget
              }
            }
          }
          
          // Continue searching if we haven't reached target yet
          if (newSum < target) {
            const nextResult = dp(idx + 1, newSum, result)
            if (nextResult.distance < result.distance || 
                (nextResult.distance === result.distance && nextResult.leftoverDeviation < result.leftoverDeviation) ||
                (nextResult.leftoverDeviation === result.leftoverDeviation && nextResult.leftover < result.leftover)) {
              result = nextResult
            }
          }
        }
      }
      
      // Try excluding this part
      const skipResult = dp(idx + 1, currentSum, bestSoFar)
      if (skipResult.leftoverDeviation < result.leftoverDeviation || 
          (skipResult.leftoverDeviation === result.leftoverDeviation && skipResult.leftover < result.leftover)) {
        result = skipResult
      }
      
      memo.set(key, result)
      return result
    }
    
    // Initial best: empty combination with large deviation
    const idealLeftover = 0 // Always target 0 for 100% usage
    const initialBest = { 
      combo: [], 
      sum: 0, 
      leftover: maxLength, 
      leftoverDeviation: maxLength - idealLeftover,
      distance: target 
    }
    
    // Limit depth for performance (only check first 50 parts in detail)
    // For large sets, use greedy approach directly
    if (sorted.length > 50) {
      return findOptimalCombinationGreedy(sorted, maxLength, target, clampLen, mustBeSafe)
    }
    
    const result = dp(0, 0, initialBest)
    
    // If DP found something good, use it (must meet requirements)
    if (result.combo.length > 0) {
      const hasLargePart = result.combo.some(cut => parseFloat(cut) > clampLen)
      const isSafe = hasLargePart && result.leftover >= 0
      if ((mustBeSafe ? isSafe : result.leftover >= 0)) {
        return result.combo
      }
    }
    
    // Fallback to efficient greedy approach
    return findOptimalCombinationGreedy(sorted, maxLength, target, clampLen, mustBeSafe)
  }
  
  // Efficient greedy combination finder - aggressively fills to target (minimize leftover)
  const findOptimalCombinationGreedy = (sorted, maxLength, targetLength, clampLen, mustBeSafe = false) => {
    const combination = []
    let total = 0
    // Target is maxLength for 100% usage (leftover = 0), or maxLength - clampLen if must be safe
    const target = mustBeSafe ? maxLength - clampLen : maxLength
    const idealLeftover = mustBeSafe ? clampLen : 0 // Target clampLen if safe required, 0 for 100% usage
    const maxAllowed = mustBeSafe ? maxLength - clampLen : maxLength // Full length if not must be safe
    
    // Aggressive greedy approach: try to fill as close to target as possible
    for (const part of sorted) {
      if (total + part <= maxAllowed) {
        const newTotal = total + part
        const leftover = maxLength - newTotal
        
        // Must be safe if required (at least one part > clampLen AND leftover >= 0), otherwise allow 100% usage (leftover >= 0)
        const currentParts = [...combination, part]
        const hasLargePart = currentParts.some(cut => parseFloat(cut) > clampLen)
        const isSafe = hasLargePart && leftover >= 0
        if ((mustBeSafe ? isSafe : leftover >= 0)) {
          const currentLeftoverDeviation = Math.abs((maxLength - total) - idealLeftover)
          const newLeftoverDeviation = Math.abs(leftover - idealLeftover)
          
          // Always add if it gets us closer to target or doesn't overshoot too much
          if (newLeftoverDeviation < currentLeftoverDeviation || 
              combination.length === 0 ||
              (newTotal <= target && newTotal > total)) {
            combination.push(part)
            total = newTotal
            
            // Perfect match: leftover exactly = ideal
            if (Math.abs(leftover - idealLeftover) <= 1) {
              break
            }
            
            // Very close to target (within 10mm)
            if (Math.abs(target - total) <= 10) {
              break
            }
          }
        } else {
          // Can't add more
          break
        }
      }
    }
    
    // If we still have space, try to add more parts to get closer to target
    // Use a map to track part usage counts properly (allows duplicates)
    const usedCounts = new Map()
    combination.forEach(p => usedCounts.set(p, (usedCounts.get(p) || 0) + 1))
    
    if (total < target - 50) {
      for (const part of sorted) {
        // Count how many times this part appears in original sorted array
        const originalCount = sorted.filter(p => p === part).length
        const usedCount = usedCounts.get(part) || 0
        
        // Skip if we've used all instances of this part
        if (usedCount >= originalCount) continue
        
        if (total + part <= maxAllowed) {
          const newTotal = total + part
          const leftover = maxLength - newTotal
          
          // Must be safe if required (at least one part > clampLen AND leftover >= 0), otherwise allow 100% usage
          const currentParts = [...combination, part]
          const hasLargePart = currentParts.some(cut => parseFloat(cut) > clampLen)
          const isSafe = hasLargePart && leftover >= 0
          if ((mustBeSafe ? isSafe : leftover >= 0)) {
            combination.push(part)
            usedCounts.set(part, usedCount + 1)
            total = newTotal
            
            if (Math.abs(target - total) <= 10 || total >= target - 50) {
              break
            }
          }
        }
      }
    }
    
    return combination.length > 0 ? combination : (sorted[0] && sorted[0] <= maxAllowed ? [sorted[0]] : [])
  }
  
  // Legacy function - now uses efficient DP solver
  const findBestCombinationForTube = (parts, maxLength, targetLength, clampLen, mustBeSafe = false) => {
    return findOptimalCombinationDP(parts, maxLength, targetLength, clampLen, mustBeSafe)
  }
  
  // Fast post-optimization with efficient data structures
  const postOptimizePackingFast = (tubes, maxTubeLength, clampLen, usableLength) => {
    const optimizedTubes = tubes.map(t => ({ ...t, cuts: [...t.cuts] }))
    
    // Build index of parts by size for fast lookup
    const partIndex = new Map() // partValue -> [ {tubeIdx, partIdx} ]
    optimizedTubes.forEach((tube, tubeIdx) => {
      tube.cuts.forEach((part, partIdx) => {
        const partVal = parseFloat(part) || 0
        if (!partIndex.has(partVal)) {
          partIndex.set(partVal, [])
        }
        partIndex.get(partVal).push({ tubeIdx, partIdx })
      })
    })
    
    let improved = true
    let passes = 0
    const maxPasses = 2
    
    while (improved && passes < maxPasses) {
      improved = false
      passes++
      
      // Sort tubes by leftover - work on tubes with leftover first (aim to minimize leftover)
      const tubesWithSpace = optimizedTubes
        .map((t, idx) => ({ 
          ...t, 
          idx, 
          availableSpace: maxTubeLength - t.used, // Full available space
          leftoverDeviation: t.leftover // How much leftover
        }))
        .filter(t => t.leftover > 0 && t.availableSpace > 0)
        .sort((a, b) => b.leftover - a.leftover) // Prioritize tubes with most leftover
      
      for (const tubeInfo of tubesWithSpace) {
        const tubeIdx = tubeInfo.idx
        const tube = optimizedTubes[tubeIdx]
        const availableSpace = maxTubeLength - tube.used
        
        // Try to find parts that fit and improve leftover
        // Check parts sorted by size (smallest first for better fit)
        const sortedParts = Array.from(partIndex.keys()).sort((a, b) => a - b)
        
        for (const partVal of sortedParts) {
          if (partVal > availableSpace) break // Too large, skip rest
          
          // Find a source tube for this part
          const locations = partIndex.get(partVal) || []
          for (const loc of locations) {
            if (loc.tubeIdx === tubeIdx) continue // Same tube
            
            const sourceTube = optimizedTubes[loc.tubeIdx]
            const newUsed = tube.used + partVal
            const newLeftover = maxTubeLength - newUsed
            
            // Check if move improves things - prioritize getting leftover closer to 0 (100% usage)
            if (newLeftover >= 0) {
              // Move if it reduces leftover (gets us closer to 0)
              if (newLeftover < tube.leftover) {
                const sourceNewUsed = sourceTube.used - partVal
                const sourceNewLeftover = maxTubeLength - sourceNewUsed
                
                // Calculate safety status for source and target (for reference, not blocking)
                const sourceParts = sourceTube.cuts.filter(c => c !== partVal)
                const sourceHasLargePart = sourceParts.some(c => parseFloat(c) > clampLen)
                const sourceWillBeSafe = sourceHasLargePart && sourceNewLeftover >= 0
                
                const targetParts = [...tube.cuts, partVal]
                const targetHasLargePart = targetParts.some(c => parseFloat(c) > clampLen)
                const targetWillBeSafe = targetHasLargePart && newLeftover >= 0
                
                // Allow move if:
                // 1. Target gets closer to 0 (reduces leftover)
                // 2. Source and target both remain valid (leftover >= 0)
                // Note: Safe tubes are preferred but not required
                if (sourceNewLeftover >= 0) {
                  // Move the part
                  sourceTube.cuts.splice(loc.partIdx, 1)
                  sourceTube.used = Math.min(sourceNewUsed, maxTubeLength)
                  // Ensure leftover is never negative
                  sourceTube.leftover = Math.max(0, maxTubeLength - sourceTube.used)
                  const sourcePartsAfter = sourceTube.cuts
                  const sourceHasLargePartAfter = sourcePartsAfter.some(c => parseFloat(c) > clampLen)
                  sourceTube.safe = sourceHasLargePartAfter && sourceTube.leftover >= 0
                  
                  tube.cuts.push(partVal)
                  tube.used = Math.min(newUsed, maxTubeLength)
                  // Ensure leftover is never negative
                  tube.leftover = Math.max(0, maxTubeLength - tube.used)
                  const targetPartsAfter = tube.cuts
                  const targetHasLargePartAfter = targetPartsAfter.some(c => parseFloat(c) > clampLen)
                  tube.safe = targetHasLargePartAfter && tube.leftover >= 0
                  
                  // Update index
                  partIndex.get(partVal).splice(partIndex.get(partVal).indexOf(loc), 1)
                  partIndex.get(partVal).push({ tubeIdx, partIdx: tube.cuts.length - 1 })
                  
                  improved = true
                  
                  // Perfect match: leftover exactly = 0 (100% usage)
                  if (newLeftover <= 1) break
                }
              }
            }
          }
          
          // Perfect match achieved: 100% usage
          if (tube.leftover <= 1) break
        }
      }
    }
    
    // Optional: Try to create at least one safe tube if possible (preferred but not required)
    const finalSafeTubes = optimizedTubes.filter(t => t.safe)
    if (finalSafeTubes.length === 0 && optimizedTubes.length > 0) {
      // Try to create one safe tube if possible, but don't fail if we can't
      let targetTube = null
      let maxPartSize = 0
      
      optimizedTubes.forEach(tube => {
        const maxPart = Math.max(...tube.cuts.map(c => parseFloat(c) || 0))
        if (maxPart > maxPartSize) {
          maxPartSize = maxPart
          targetTube = tube
        }
      })
      
      // If target tube doesn't have a part > clampLen, try to add one (if it improves efficiency)
      if (targetTube && !targetTube.cuts.some(c => parseFloat(c) > clampLen)) {
        // Find parts > clampLen from other tubes to move here (only if it doesn't worsen leftover)
        for (let otherIdx = 0; otherIdx < optimizedTubes.length; otherIdx++) {
          const otherTube = optimizedTubes[otherIdx]
          if (otherTube === targetTube) continue
          
          const largeParts = otherTube.cuts.filter(c => parseFloat(c) > clampLen).sort((a, b) => a - b)
          for (const part of largeParts) {
            const partVal = parseFloat(part) || 0
            // Only move if it doesn't significantly worsen leftover (within 50mm)
            if (targetTube.used + partVal <= maxTubeLength && 
                (maxTubeLength - (targetTube.used + partVal)) <= (targetTube.leftover + 50)) {
              const partIdx = otherTube.cuts.indexOf(part)
              if (partIdx > -1) {
                otherTube.cuts.splice(partIdx, 1)
                otherTube.used = Math.max(0, otherTube.used - partVal)
                // Ensure leftover is never negative
                otherTube.leftover = Math.max(0, maxTubeLength - otherTube.used)
                const otherHasLargePart = otherTube.cuts.some(c => parseFloat(c) > clampLen)
                otherTube.safe = otherHasLargePart && otherTube.leftover >= 0
                
                targetTube.cuts.push(part)
                targetTube.used = Math.min(targetTube.used + partVal, maxTubeLength)
                // Ensure leftover is never negative
                targetTube.leftover = Math.max(0, maxTubeLength - targetTube.used)
                targetTube.safe = partVal > clampLen && targetTube.leftover >= 0
                
                break
              }
            }
          }
          
          if (targetTube.safe) break
        }
      }
    }
    
    return optimizedTubes
  }
  
  // Legacy function for backward compatibility
  const postOptimizePacking = postOptimizePackingFast

  // Find optimal combination - SIMPLIFIED for performance (no backtracking)
  const findOptimalCombination = (parts, maxLength, targetLength, clampLen) => {
    try {
      if (!parts || parts.length === 0) return []

      const sorted = [...parts].sort((a, b) => b - a)
      const combination = []
      let total = 0
      const minSafeFill = maxLength - clampLen
      
      // Simple greedy: fill as close to target as possible while staying safe
      for (const part of sorted) {
        const partValue = parseFloat(part) || 0
        if (partValue > 0 && total + partValue <= maxLength) {
          const newTotal = total + partValue
          const leftover = maxLength - newTotal
          
          // Prefer combinations that are safe and close to target
          if (newTotal <= maxLength) {
            // If adding this part keeps us safe OR gets us closer to target, add it
            if (leftover >= clampLen || newTotal <= targetLength || combination.length === 0) {
              combination.push(part)
              total = newTotal
              
              // If we're safe and close to target, we're done
              if (leftover >= clampLen && newTotal >= targetLength - 50) {
                break
              }
            }
          }
        }
      }

      return combination.length > 0 ? combination : (sorted[0] && sorted[0] <= maxLength ? [sorted[0]] : [])
    } catch (error) {
      console.error('Error in findOptimalCombination:', error)
      // Ultra-simple fallback
      const sorted = [...parts].sort((a, b) => b - a)
      const combination = []
      let total = 0
      for (const part of sorted) {
        const partValue = parseFloat(part) || 0
        if (partValue > 0 && total + partValue <= maxLength) {
          combination.push(part)
          total += partValue
          if (total >= targetLength - 100) break
        }
      }
      return combination
    }
  }

  // Optimized combinatorial: Try to maximize utilization by looking ahead
  const optimizedCombinatorial = (allParts, maxTubeLength, clampLen, usableLength) => {
    const sortedParts = [...allParts].sort((a, b) => b - a)
    const tubes = []

    // Create a working copy with indices to track which parts are used
    let remainingParts = sortedParts.map((part, idx) => ({ part, originalIdx: idx }))

    while (remainingParts.length > 0) {
      const isLastTube = remainingParts.length <= 3 // Heuristic: last tube if few parts remain
      
      // Extract just the part values for findBestCombination
      const availableParts = remainingParts.map(p => p.part)
      
      // Try to find best combination to fill this tube close to maxTubeLength (100% usage)
      const bestCombination = findBestCombination(
        availableParts,
        maxTubeLength,
        maxTubeLength
      )

      if (bestCombination.length > 0) {
        const used = bestCombination.reduce((sum, p) => sum + p, 0)
        const tube = {
          tubeNumber: tubes.length + 1,
          cuts: [...bestCombination],
          used: Math.min(used, maxTubeLength),
          leftover: Math.max(0, maxTubeLength - used),
          safe: (maxTubeLength - used) >= clampLen,
          isFinal: isLastTube
        }

        tubes.push(tube)
        
        // Remove used parts - match by value and remove one instance each
        const usedInCombination = new Map()
        bestCombination.forEach(part => {
          usedInCombination.set(part, (usedInCombination.get(part) || 0) + 1)
        })
        
        remainingParts = remainingParts.filter(({ part, originalIdx }) => {
          const count = usedInCombination.get(part)
          if (count && count > 0) {
            usedInCombination.set(part, count - 1)
            return false // Remove this part
          }
          return true // Keep this part
        })
      } else {
        // Fallback: take the largest remaining part
        const { part } = remainingParts.shift()
        tubes.push({
          tubeNumber: tubes.length + 1,
          cuts: [part],
          used: part,
          leftover: Math.max(0, maxTubeLength - part),
          safe: (maxTubeLength - part) >= clampLen,
          isFinal: true
        })
      }
    }

    // Mark the last tube as final
    if (tubes.length > 0) {
      tubes.forEach((tube, idx) => {
        tube.isFinal = (idx === tubes.length - 1)
      })
    }

    return validateAndFormatResult(tubes, maxTubeLength, clampLen)
  }

  // Find best combination of parts that fits in the tube (greedy subset sum)
  const findBestCombination = (parts, maxLength, targetLength) => {
    if (parts.length === 0) return []
    
    // Sort by length descending
    const sorted = [...parts].sort((a, b) => b - a)
    const combination = []
    const usedIndices = new Set()
    let total = 0
    const tolerance = 50 // Allow up to 50mm below target for flexibility

    // Greedily select parts that fit and get us close to target
    for (let i = 0; i < sorted.length; i++) {
      if (usedIndices.has(i)) continue
      
      const part = sorted[i]
      if (total + part <= maxLength) {
        // Prefer combinations close to targetLength but not over
        if (total + part <= targetLength || combination.length === 0) {
          combination.push(part)
          usedIndices.add(i)
          total += part
        }
        // If adding this part gets us very close to target, stop
        if (total >= targetLength - tolerance) {
          break
        }
      }
    }

    // If we have space, try to add smaller parts
    if (total < targetLength - tolerance) {
      for (let i = 0; i < sorted.length; i++) {
        if (usedIndices.has(i)) continue
        
        const part = sorted[i]
        if (total + part <= maxLength) {
          combination.push(part)
          usedIndices.add(i)
          total += part
          if (total >= targetLength - tolerance || total >= maxLength - 100) {
            break
          }
        }
      }
    }

    return combination
  }

  // Validate and format the result
  const validateAndFormatResult = (tubes, maxTubeLength, clampLen) => {
    try {
      if (!tubes || tubes.length === 0) {
        return null
      }

      // Ensure all tubes have correct properties
      tubes.forEach((tube, index) => {
        if (!tube.cuts || !Array.isArray(tube.cuts) || tube.cuts.length === 0) {
          throw new Error(`Tube ${index + 1} has invalid cuts`)
        }
        tube.tubeNumber = index + 1
        tube.used = tube.cuts.reduce((sum, cut) => sum + (parseFloat(cut) || 0), 0)
        // Ensure used doesn't exceed maxTubeLength (safety check)
        tube.used = Math.min(tube.used, maxTubeLength)
        // Ensure leftover is never negative
        tube.leftover = Math.max(0, maxTubeLength - tube.used)
        // Safe if: at least one part length > clampLen AND leftover >= 0 (non-negative)
        const hasLargePart = tube.cuts.some(cut => parseFloat(cut) > clampLen)
        tube.safe = hasLargePart && tube.leftover >= 0
      })

      // Validate: Each tube must have sum of cuts > clampLength
      const invalidTubes = tubes.filter(tube => tube.used <= clampLen || tube.used <= 0)
      if (invalidTubes.length > 0) {
        return null
      }

      const safeTubesCount = tubes.filter(tube => tube.safe).length
      
      const summary = {
        totalTubes: tubes.length,
        totalLeftover: tubes.reduce((sum, tube) => sum + (tube.leftover || 0), 0),
        safeTubes: safeTubesCount,
        averageLeftover: tubes.length > 0 
          ? tubes.reduce((sum, tube) => sum + (tube.leftover || 0), 0) / tubes.length 
          : 0,
        utilizationRate: tubes.length > 0
          ? (tubes.reduce((sum, tube) => sum + (tube.used || 0), 0) / (tubes.length * (maxTubeLength - clampLen))) * 100
          : 0
      }

      return {
        tubes,
        summary,
        isValid: tubes.length > 0 // Allow nesting even without safe tubes
      }
    } catch (error) {
      console.error('Error in validateAndFormatResult:', error)
      return null
    }
  }

  // Export to CSV
  const exportToCSV = () => {
    if (!results) return

    const csvRows = []
    
    // Header with nesting information
    csvRows.push(['Tube Cutting Nesting Plan'])
    csvRows.push(['Generated:', new Date().toLocaleString()])
    csvRows.push([])
    
    // Calculate unique sizes nested
    const allCuts = []
    results.tubes.forEach(tube => {
      allCuts.push(...tube.cuts)
    })
    const uniqueSizes = [...new Set(allCuts)].sort((a, b) => b - a)
    const sizesNestedCount = uniqueSizes.length
    
    csvRows.push(['Number of Tubes', results.summary.totalTubes])
    csvRows.push(['Number of Sizes Nested', sizesNestedCount])
    csvRows.push(['Unique Sizes (mm)', uniqueSizes.join('; ')])
    csvRows.push([])
    
    // Tube details
    csvRows.push(['Tube Details'])
    csvRows.push(['Tube ID', 'Cuts (mm)', 'Used (mm)', 'Leftover (mm)', 'Safe'])
    
    results.tubes.forEach(tube => {
      csvRows.push([
        tube.tubeNumber,
        tube.cuts.join('; '),
        tube.used.toFixed(2),
        tube.leftover.toFixed(2),
        tube.safe ? 'Yes' : 'No'
      ])
    })

    csvRows.push([])
    
    // Required Sizes and Quantities
    csvRows.push(['Required Sizes and Quantities'])
    csvRows.push(['Size (mm)', 'Quantity'])
    
    // Calculate required sizes from parts input
    const requiredSizesMap = new Map()
    parts.forEach(part => {
      const length = parseFloat(part.length)
      const quantity = parseInt(part.quantity)
      if (length > 0 && quantity > 0) {
        const currentQty = requiredSizesMap.get(length) || 0
        requiredSizesMap.set(length, currentQty + quantity)
      }
    })
    
    // Sort by size (descending)
    const requiredSizes = Array.from(requiredSizesMap.entries())
      .sort((a, b) => b[0] - a[0])
    
    requiredSizes.forEach(([size, qty]) => {
      csvRows.push([size.toFixed(2), qty])
    })
    
    csvRows.push([])
    csvRows.push(['Summary'])
    csvRows.push(['Total Tubes', results.summary.totalTubes])
    csvRows.push(['Total Leftover (mm)', results.summary.totalLeftover.toFixed(2)])
    csvRows.push(['Average Leftover (mm)', results.summary.averageLeftover.toFixed(2)])
    csvRows.push(['Safe Tubes', results.summary.safeTubes])
    if (results.summary.utilizationRate !== undefined) {
      csvRows.push(['Utilization Rate (%)', results.summary.utilizationRate.toFixed(2)])
    }
    csvRows.push(['Number of Unique Sizes Nested', sizesNestedCount])

    const csvContent = csvRows.map(row => row.join(',')).join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `tube_nesting_${new Date().toISOString().split('T')[0]}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 py-8 px-4">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-slate-800 mb-2">
            Tube Cutting Nesting Optimizer
          </h1>
          <p className="text-slate-600">
            Optimize your tube cutting operations with intelligent nesting
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Input Section */}
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h2 className="text-2xl font-semibold text-slate-800 mb-6">
              Input Parameters
            </h2>

            {/* Tube Parameters */}
            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Raw Tube Length (mm)
                </label>
                <input
                  type="number"
                  value={rawTubeLength}
                  onChange={(e) => setRawTubeLength(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  min="1"
                />
                <p className="text-xs text-slate-500 mt-1">
                  The total length of raw tube material. Full length is usable for cutting.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Clamp/Holding Length (mm)
                </label>
                <input
                  type="number"
                  value={clampLength}
                  onChange={(e) => setClampLength(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  min="0"
                />
                <p className="text-xs text-slate-500 mt-1">
                  Minimum leftover required for safe clamping. At least one tube will have leftover ≥ this value for safety.
                </p>
              </div>
            </div>

            {/* Bulk Input */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Bulk Input (Format: size × quantity, one per line)
              </label>
              <div className="flex gap-2">
                <textarea
                  value={bulkInput}
                  onChange={(e) => setBulkInput(e.target.value)}
                  placeholder="Example:&#10;1725 × 8&#10;1500 × 12&#10;965 × 24"
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                  rows={4}
                />
                <button
                  onClick={parseBulkInput}
                  className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors whitespace-nowrap"
                >
                  Parse & Fill
                </button>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Supports formats: "1725 × 8", "1200 x 5", "1200x5", "1200, 5", or "1200 5" (one per line)
              </p>
            </div>

            {/* Parts Table */}
            <div className="mb-6">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-semibold text-slate-800">
                  Parts to Cut
                </h3>
                <button
                  onClick={addPart}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2"
                >
                  <span>+</span> Add Row
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="px-4 py-2 text-left text-sm font-medium text-slate-700">
                        Length (mm)
                      </th>
                      <th className="px-4 py-2 text-left text-sm font-medium text-slate-700">
                        Quantity
                      </th>
                      <th className="px-4 py-2 text-left text-sm font-medium text-slate-700 w-20">
                        Action
                      </th>
                    </tr>
                  </thead>
                    <tbody>
                    {parts.map((part, index) => {
                      const isLastRow = index === parts.length - 1
                      return (
                      <tr key={part.id} className="border-b border-slate-200">
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            value={part.length}
                            onChange={(e) => updatePart(part.id, 'length', e.target.value)}
                            data-part-id={part.id}
                            className="w-full px-3 py-1 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                            placeholder="e.g. 1200"
                            min="1"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            value={part.quantity}
                            onChange={(e) => updatePart(part.id, 'quantity', e.target.value)}
                            onKeyDown={(e) => handleKeyDown(e, part.id, isLastRow)}
                            className="w-full px-3 py-1 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                            placeholder={isLastRow ? "e.g. 5 (Tab to add row)" : "e.g. 5"}
                            min="1"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <button
                            onClick={() => removePart(part.id)}
                            className="px-3 py-1 bg-red-500 text-white rounded hover:bg-red-600 transition-colors text-sm"
                            disabled={parts.length === 1}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Calculate Button with Progress */}
            <div className="space-y-2">
              <button
                onClick={calculateNesting}
                disabled={isCalculating}
                className={`w-full py-3 bg-gradient-to-r from-blue-600 to-blue-700 text-white font-semibold rounded-lg transition-all shadow-lg hover:shadow-xl ${
                  isCalculating 
                    ? 'opacity-50 cursor-not-allowed' 
                    : 'hover:from-blue-700 hover:to-blue-800'
                }`}
              >
                {isCalculating ? (
                  <span className="flex items-center justify-center gap-2">
                    <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Calculating...
                  </span>
                ) : (
                  'Calculate Nesting'
                )}
              </button>
              
              {/* Progress Indicator */}
              {isCalculating && progress.total > 0 && (
                <div className="w-full bg-slate-200 rounded-full h-2.5">
                  <div 
                    className="bg-blue-600 h-2.5 rounded-full transition-all duration-300 ease-out"
                    style={{ width: `${(progress.current / progress.total) * 100}%` }}
                  ></div>
                </div>
              )}
              
              {isCalculating && progress.strategy && (
                <p className="text-sm text-slate-600 text-center">
                  {progress.strategy} ({progress.current}/{progress.total})
                </p>
              )}
            </div>
          </div>

          {/* Results Section */}
          <div className="bg-white rounded-lg shadow-lg p-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-semibold text-slate-800">
                Nesting Results
              </h2>
              {results && (
                <button
                  onClick={exportToCSV}
                  className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors flex items-center gap-2"
                >
                  <span>📥</span> Export CSV
                </button>
              )}
            </div>

            {/* Warning Message */}
            {warning && (
              <div className="mb-4 p-4 bg-yellow-50 border-l-4 border-yellow-400 rounded">
                <div className="flex">
                  <div className="flex-shrink-0">
                    <span className="text-yellow-400 text-xl">⚠️</span>
                  </div>
                  <div className="ml-3">
                    <p className="text-sm text-yellow-800">{warning}</p>
                  </div>
                </div>
              </div>
            )}

            {!results ? (
              <div className="text-center py-12 text-slate-400">
                <p className="text-lg">Enter parameters and click "Calculate Nesting" to see results</p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Tubes List */}
                <div className="space-y-3 max-h-96 overflow-y-auto">
                  {results.tubes.map((tube) => (
                    <div
                      key={tube.tubeNumber}
                      className={`border rounded-lg p-4 ${
                        tube.safe
                          ? 'border-green-300 bg-green-50'
                          : 'border-orange-300 bg-orange-50'
                      }`}
                    >
                      <div className="flex justify-between items-start mb-2">
                        <h3 className="font-semibold text-slate-800">
                          Tube #{tube.tubeNumber}
                        </h3>
                        <span
                          className={`px-2 py-1 rounded text-xs font-medium ${
                            tube.safe
                              ? 'bg-green-200 text-green-800'
                              : 'bg-orange-200 text-orange-800'
                          }`}
                        >
                          {tube.safe ? '✅ Safe' : '⚠️ Unsafe'}
                        </span>
                      </div>
                      <div className="text-sm text-slate-600 space-y-1">
                        <p>
                          <span className="font-medium">Cuts:</span>{' '}
                          {tube.cuts.map((cut, idx) => (
                            <span key={idx}>
                              {cut} mm{idx < tube.cuts.length - 1 ? ', ' : ''}
                            </span>
                          ))}
                        </p>
                        <p>
                          <span className="font-medium">Used:</span>{' '}
                          {tube.used.toFixed(2)} mm
                        </p>
                        <p>
                          <span className="font-medium">Leftover:</span>{' '}
                          {tube.leftover.toFixed(2)} mm
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Summary */}
                <div className="mt-6 pt-4 border-t border-slate-200">
                  <h3 className="text-lg font-semibold text-slate-800 mb-3">
                    Summary
                  </h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-slate-50 rounded-lg p-3">
                      <p className="text-sm text-slate-600">Total Tubes</p>
                      <p className="text-2xl font-bold text-slate-800">
                        {results.summary.totalTubes}
                      </p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-3">
                      <p className="text-sm text-slate-600">Safe Tubes</p>
                      <p className="text-2xl font-bold text-green-600">
                        {results.summary.safeTubes}
                      </p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-3">
                      <p className="text-sm text-slate-600">Total Leftover</p>
                      <p className="text-2xl font-bold text-slate-800">
                        {results.summary.totalLeftover.toFixed(2)} mm
                      </p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-3">
                      <p className="text-sm text-slate-600">Avg. Leftover</p>
                      <p className={`text-2xl font-bold ${
                        results.summary.averageLeftover <= 100 
                          ? 'text-green-600' 
                          : results.summary.averageLeftover <= 200 
                          ? 'text-yellow-600' 
                          : 'text-red-600'
                      }`}>
                        {results.summary.averageLeftover.toFixed(2)} mm
                      </p>
                      {results.summary.averageLeftover > 100 && (
                        <p className="text-xs text-slate-500 mt-1">Target: ≤ 100 mm</p>
                      )}
                    </div>
                    {results.summary.utilizationRate !== undefined && (
                      <div className="bg-slate-50 rounded-lg p-3">
                        <p className="text-sm text-slate-600">Utilization Rate</p>
                        <p className={`text-2xl font-bold ${
                          results.summary.utilizationRate >= 90 
                            ? 'text-green-600' 
                            : results.summary.utilizationRate >= 75 
                            ? 'text-yellow-600' 
                            : 'text-red-600'
                        }`}>
                          {results.summary.utilizationRate.toFixed(1)}%
                        </p>
                        <p className="text-xs text-slate-500 mt-1">Target: ≥ 90%</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="text-center mt-8 text-sm text-slate-500">
          <p>Tube Cutting Nesting Optimizer v1.0 | Built with React + Vite</p>
        </div>
      </div>
    </div>
  )
}

export default App

