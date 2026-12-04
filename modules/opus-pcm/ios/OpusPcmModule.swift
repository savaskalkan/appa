import AVFoundation
import ExpoModulesCore

// Decodes the pendant's Opus packets to 16-bit PCM with iOS's built-in Opus decoder, for services
// that only accept WAV/MP3. Input: packets as [u16 big-endian length][bytes]... Output: mono PCM16 LE.
public class OpusPcmModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OpusPcm")

    AsyncFunction("decode") { (packed: Data, sampleRate: Double) -> Data in
      try decodeOpus(unpack(packed), sampleRate: sampleRate)
    }
  }
}

struct OpusDecodeError: Error, CustomStringConvertible {
  let description: String
}

func unpack(_ raw: Data) -> [Data] {
  let bytes = [UInt8](raw)
  var packets: [Data] = []
  var o = 0
  while o + 2 <= bytes.count {
    let len = Int(bytes[o]) << 8 | Int(bytes[o + 1])
    guard o + 2 + len <= bytes.count else { break }
    packets.append(Data(bytes[(o + 2)..<(o + 2 + len)]))
    o += 2 + len
  }
  return packets
}

func decodeOpus(_ packets: [Data], sampleRate: Double) throws -> Data {
  var asbd = AudioStreamBasicDescription(
    mSampleRate: sampleRate, mFormatID: kAudioFormatOpus, mFormatFlags: 0, mBytesPerPacket: 0,
    mFramesPerPacket: UInt32(sampleRate / 50), mBytesPerFrame: 0, mChannelsPerFrame: 1, mBitsPerChannel: 0, mReserved: 0)
  guard let inFormat = AVAudioFormat(streamDescription: &asbd),
        let outFormat = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: sampleRate, channels: 1, interleaved: true),
        let converter = AVAudioConverter(from: inFormat, to: outFormat)
  else { throw OpusDecodeError(description: "Opus çözücü açılamadı") }

  var index = 0
  var pcm = Data()
  while true {
    guard let out = AVAudioPCMBuffer(pcmFormat: outFormat, frameCapacity: AVAudioFrameCount(sampleRate)) else { break }
    var error: NSError?
    let status = converter.convert(to: out, error: &error) { _, inputStatus in
      if index >= packets.count {
        inputStatus.pointee = .endOfStream
        return nil
      }
      let p = packets[index]
      index += 1
      let buf = AVAudioCompressedBuffer(format: inFormat, packetCapacity: 1, maximumPacketSize: p.count)
      p.withUnsafeBytes { buf.data.copyMemory(from: $0.baseAddress!, byteCount: p.count) }
      buf.byteLength = UInt32(p.count)
      buf.packetCount = 1
      buf.packetDescriptions![0] = AudioStreamPacketDescription(mStartOffset: 0, mVariableFramesInPacket: 0, mDataByteSize: UInt32(p.count))
      inputStatus.pointee = .haveData
      return buf
    }
    if let ch = out.int16ChannelData, out.frameLength > 0 {
      pcm.append(UnsafeBufferPointer(start: ch[0], count: Int(out.frameLength)))
    }
    if status == .error { throw OpusDecodeError(description: error?.localizedDescription ?? "Opus çözülemedi") }
    if status == .endOfStream || out.frameLength == 0 { break }
  }
  return pcm
}
